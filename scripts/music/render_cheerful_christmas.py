#!/usr/bin/env python3
"""Rebuild the site's project-owned, sample-free Christmas instrumental.

Requires Python, numpy, scipy and ffmpeg. Run from any directory:
  python scripts/music/render_cheerful_christmas.py
The web application only downloads the resulting MP3; this is not runtime code.
"""
from pathlib import Path
import argparse
import json
import math
import subprocess
import tempfile
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output', type=Path, default=ROOT / 'dist/assets/music/we-wish-you-cheerful.mp3')
parser.add_argument('--metrics', type=Path)
args = parser.parse_args()
SR, BPM = 44100, 150
BEAT, BEATS_PER_BAR = 60 / BPM, 3
BAR = BEAT * BEATS_PER_BAR
rng = np.random.default_rng(20261128)
NAMES = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5,
         'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}

def midi(note):
    return note if isinstance(note, int) else (int(note[-1]) + 1) * 12 + NAMES[note[:-1]]

def freq(note):
    return 440 * 2 ** ((midi(note) - 69) / 12)

# Traditional monophonic melody, independently voiced in C major. Each row is
# one 3/4 bar. Accompaniment, interludes, dynamics and recording are project-made.
verse = [
    [('C5', 1), ('C5', .5), ('D5', .5), ('C5', .5), ('B4', .5)],
    [('A4', 1), ('A4', 1), ('A4', 1)],
    [('D5', 1), ('D5', .5), ('E5', .5), ('D5', .5), ('C5', .5)],
    [('B4', 1), ('G4', 1), ('G4', 1)],
    [('E5', 1), ('E5', .5), ('F5', .5), ('E5', .5), ('D5', .5)],
    [('C5', 1), ('A4', 1), ('G4', .5), ('G4', .5)],
    [('A4', 1), ('D5', 1), ('B4', 1)],
    [('C5', 2), ('G4', 1)],
]
refrain = [
    [('C5', 1), ('C5', 1), ('C5', 1)],
    [('B4', 2), ('B4', 1)],
    [('C5', 1), ('B4', 1), ('A4', 1)],
    [('G4', 2), ('D5', 1)],
    [('E5', 1), ('D5', 1), ('C5', 1)],
    [('G5', 1), ('G4', 1), ('G4', .5), ('G4', .5)],
    [('A4', 1), ('D5', 1), ('B4', 1)],
    [('C5', 3)],
]
assert all(sum(duration for _, duration in bar) == 3 for bar in verse + refrain)
chords = {
    'C': ([60, 64, 67], 36), 'C7': ([60, 64, 67, 70], 36),
    'F': ([60, 65, 69], 41), 'G': ([59, 62, 67], 43),
    'G7': ([59, 62, 65, 67], 43), 'D7': ([60, 62, 66, 69], 38),
    'E7': ([59, 62, 64, 68], 40), 'Am': ([60, 64, 69], 45),
    'Dm': ([62, 65, 69], 38), 'Gm': ([58, 62, 67], 43),
}
# Intro 2 bars; 3 complete 16-bar statements; two 4-bar interludes; coda 4 bars.
TOTAL_BARS = 62
DURATION = TOTAL_BARS * BAR + 1.5
track = np.zeros((round(DURATION * SR), 2), dtype=np.float64)
cache = {}

def put(sound, start, amplitude=1, pan=0):
    offset = max(0, round(start * SR))
    n = min(len(sound), len(track) - offset)
    if n <= 0:
        return
    theta = (max(-1, min(1, pan)) + 1) * math.pi / 4
    track[offset:offset+n, 0] += sound[:n] * amplitude * math.cos(theta)
    track[offset:offset+n, 1] += sound[:n] * amplitude * math.sin(theta)

def tone(note, duration, kind):
    key = (midi(note), round(duration, 4), kind)
    if key in cache:
        return cache[key]
    t = np.arange(round(duration * SR)) / SR
    f = freq(note)
    if kind == 'keyboard':
        x = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / decay)
                for r, a, decay in [(1, 1, .50), (2, .40, .23), (3, .16, .15), (4, .035, .1)])
        x *= 1 - np.exp(-t / .004)
    elif kind == 'glock':
        x = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / decay)
                for r, a, decay in [(1, 1, .62), (2.756, .19, .24), (4.08, .075, .13)])
        x *= 1 - np.exp(-t / .0025)
    elif kind == 'bass':
        x = (np.sin(2*np.pi*f*t) + .28*np.sin(2*np.pi*f*2*t) + .1*np.sin(2*np.pi*f*3*t))
        x *= (1-np.exp(-t/.006)) * np.exp(-t/.22)
    else:  # light pizzicato chord / counter-melody
        x = np.sin(2*np.pi*f*t) + .29*np.sin(2*np.pi*f*2*t) + .12*np.sin(2*np.pi*f*3*t)
        x *= (1-np.exp(-t/.0035)) * np.exp(-t/.12)
    x *= np.minimum(1, (duration-t)/.035)
    cache[key] = x
    return x

def sleigh_bell(seed):
    # Multiple inharmonic metal resonances plus high-passed seeded noise.
    local = np.random.default_rng(seed)
    t = np.arange(round(.13*SR))/SR
    resonances = sum(np.sin(2*np.pi*f*t+local.uniform(0, 2*np.pi))
                     for f in [2610, 3870, 4815, 6320, 7590]) / 5
    noise = sosfilt(butter(2, 3800, fs=SR, btype='highpass', output='sos'), local.normal(0,1,len(t)))
    return (resonances*.7 + noise*.18) * np.exp(-t/.035) * (1-np.exp(-t/.001))

bells = [sleigh_bell(i+1200) for i in range(8)]
# Soft kick and short brushed backbeat keep the 3/4 dance pulse clear.
t = np.arange(round(.18*SR))/SR
kick = np.sin(2*np.pi*(58*t+4*(1-np.exp(-t/.03)))) * np.exp(-t/.045) * (1-np.exp(-t/.002))
t = np.arange(round(.095*SR))/SR
brush = sosfilt(butter(2, [1700,6800], fs=SR, btype='bandpass', output='sos'), rng.normal(0,1,len(t)))
brush *= np.exp(-t/.022) * (1-np.exp(-t/.0015))

harmony = ['C','F','D7','G','E7','Am','Dm','C',
           'C','G','C','G','C','G','Dm','C']

def accompany(bar, chord_name, transpose=0, fullness=1, final=False):
    notes, bass = chords[chord_name]
    notes = [n+transpose for n in notes]
    bass += transpose
    start = bar*BAR
    put(tone(bass, .42, 'bass'), start, .145*fullness, -.12)
    if not final:
        put(tone(bass+7, .27, 'bass'), start+2.5*BEAT, .036*fullness, -.08)
    for beat in [1,2]:
        for n in notes:
            put(tone(n, .27, 'pluck'), start+beat*BEAT, .038*fullness, -.26)
    # Light syncopated upper keyboard answer, kept below the melody.
    for step, n in enumerate([notes[1], notes[-1], notes[0]+12]):
        put(tone(n, .32, 'keyboard'), start+(.5+step)*BEAT, .026*fullness, .30)
    for step in range(6):
        accent = .042 if step%2==0 else .023
        put(bells[(bar+step)%len(bells)], start+step*.5*BEAT, accent*fullness, .10 if step%2 else -.10)
    put(kick, start, .085*fullness)
    put(brush, start+BEAT, .022*fullness, -.14)
    put(brush, start+2*BEAT, .027*fullness, .14)

# Compact opening: the melody's pickup is audible within the first two seconds.
for bar,chord in enumerate(['C','G']):
    accompany(bar, chord, fullness=.76)
for pitch,beat in [('C5',0),('E5',.5),('G5',1),('C6',2),('D5',3),('B4',4),('G4',5)]:
    put(tone(pitch,.8,'glock'), beat*BEAT, .10, .12)

starts = [2,22,42]
transposes = [0,5,0]
for take,(start,transpose) in enumerate(zip(starts,transposes)):
    for bar, phrase in enumerate(verse+refrain):
        absolute = start+bar
        accompany(absolute,harmony[bar],transpose,fullness=[.9,1,1.04][take])
        if bar==6 or bar==14:
            # A dominant answer on the last beat resolves the two cadences.
            for n in [59,62,65]:put(tone(n+transpose,.28,'pluck'),absolute*BAR+2*BEAT,.035,-.24)
        beat=0
        for index,(pitch,duration) in enumerate(phrase):
            note=midi(pitch)+transpose
            when=absolute*BAR+beat*BEAT
            length=max(.21,duration*BEAT*.92+.09)
            strength=.17*(1.07 if index==0 else .97)
            put(tone(note,length,'keyboard'),when,strength,pan=-.025)
            put(tone(note, min(1.3,length+.28),'glock'),when,.083,pan=.13)
            if take==2 and duration>=1:
                put(tone(note+12,.60,'glock'),when,.021,pan=-.18)
            beat+=duration

# Original bridge phrases; the first leads to F, the second brings us back to C.
interludes=[(18,['Am','Dm','G','C7'],[['A4','C5','E5'],['A4','D5','F5'],['B4','D5','G5'],['E5','D5','C5']]),
            (38,['Dm','Gm','G7','G7'],[['A4','D5','F5'],['A#4','D5','G5'],['B4','D5','G5'],['D5','B4','G4']])]
for start, chord_names, phrases in interludes:
    for i,(chord,phrase) in enumerate(zip(chord_names,phrases)):
        accompany(start+i,chord,fullness=.85)
        for beat,pitch in enumerate(phrase):
            put(tone(pitch,.64,'keyboard'),(start+i)*BAR+beat*BEAT,.105,pan=.10)
            put(tone(pitch,.70,'glock'),(start+i)*BAR+beat*BEAT,.045,pan=-.12)
# Final four bars echo the familiar cadence, ending with a natural ringing tonic.
ending=[('G',[('A4',1),('D5',1),('B4',1)]),('C',[('C5',3)]),
        ('G',[('D5',1),('B4',1),('G4',1)]),('C',[('C5',3)])]
for i,(chord,phrase) in enumerate(ending):
    bar=58+i
    accompany(bar,chord,fullness=.9 if i<3 else .65,final=i==3)
    beat=0
    for pitch,duration in phrase:
        put(tone(pitch,1.35 if duration==3 else .53,'keyboard'),bar*BAR+beat*BEAT,.145)
        put(tone(midi(pitch)+12,1.4 if duration==3 else .65,'glock'),bar*BAR+beat*BEAT,.052,.12)
        beat+=duration
    if i==3:
        for pitch in ['C4','E4','G4','C5']:
            put(tone(pitch,1.7,'glock'),bar*BAR,.035,-.05)

# A short, lively room response; no external sample or impulse response.
wet=np.zeros_like(track)
for channel in range(2):
    time=np.arange(round(.90*SR))/SR
    ir=rng.normal(0,1,len(time))*np.exp(-time/.19)
    ir=sosfilt(butter(2,5200,fs=SR,output='sos'),ir)
    ir[:round(.014*SR)]=0
    ir/=max(np.sqrt(np.sum(ir*ir)),1e-9)
    for delay,amp in [(.028+channel*.004,.22),(.053-channel*.003,.12),(.087+channel*.006,.07)]:
        ir[round(delay*SR)]+=amp
    wet[:,channel]=fftconvolve(track[:,channel],ir,mode='full')[:len(track)]
track=track*.9+wet*.10
track=sosfilt(butter(2,8000,fs=SR,output='sos'),track,axis=0)
track=sosfilt(butter(2,45,fs=SR,btype='highpass',output='sos'),track,axis=0)
# Gentle peak shaping preserves the dance pulse without transient clipping.
track=np.tanh(track*1.15)
fadein=np.minimum(1,np.arange(len(track))/(SR*.055))
fadeout=np.minimum(1,(len(track)-1-np.arange(len(track)))/(SR*1.2))
track*=np.minimum(fadein,fadeout)[:,None]
track*=.84/max(float(np.max(np.abs(track))),1e-9)
args.output.parent.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(prefix='starlight-music-') as tmp:
    wav=Path(tmp)/'cheerful.wav'
    wavfile.write(wav,SR,np.round(track*32767).astype(np.int16))
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),
        '-codec:a','libmp3lame','-b:a','128k','-ar',str(SR),'-map_metadata','-1',
        '-metadata','title=We Wish You a Merry Christmas — Cheerful Christmas',
        '-metadata','artist=Starlight Christmas Card',
        '-metadata','comment=Traditional English melody; project-owned synthetic instrumental arrangement.',
        str(args.output)],check=True)
metrics={'bpm':BPM,'time_signature':'3/4','duration_seconds':len(track)/SR,
         'sample_rate':SR,'channels':2,'peak':float(np.max(np.abs(track))),
         'rms':float(np.sqrt(np.mean(track*track))),
         'clipped_samples':int(np.sum(np.abs(track)>=1)),
         'file_bytes':args.output.stat().st_size,'file':args.output.name}
if args.metrics:
    args.metrics.parent.mkdir(parents=True,exist_ok=True)
    args.metrics.write_text(json.dumps(metrics,indent=2)+'\n')
print(json.dumps(metrics,indent=2))
