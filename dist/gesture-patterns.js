/* Landmark-based interaction heuristics. No camera or network access in this module. */
(function (global) {
  'use strict';

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const average = points => ({
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length
  });
  // Recognition often runs below the display refresh rate on phones. Histories
  // use elapsed time and tolerate one slow inference; they never invent samples.
  const OBSERVATION_GAP = 750;
  const MOTION_WINDOW = 2000;
  const PALM_DOWN_HOLD = 550;
  const PALM_DROPOUT = 450;
  const HEART_HOLD = 1000;

  function describeHands(result, aspect) {
    return (result.landmarks || []).slice(0, 2).map((landmarks, index) => {
      const finitePoint = point => point && Number.isFinite(point.x) && Number.isFinite(point.y);
      if (!Array.isArray(landmarks) || landmarks.length < 21 ||
          [0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].some(i => !finitePoint(landmarks[i]))) return null;
      // Palm and pointing commands use the wrist and four long fingers only.
      // An occluded/out-of-frame thumb must not invalidate those commands.
      const points = Array.from({ length: 21 }, (_, i) => finitePoint(landmarks[i]) ? { x: landmarks[i].x * aspect, y: landmarks[i].y } : null);
      const palm = average([0, 5, 9, 13, 17].map(i => points[i]));
      const scale = Math.max(distance(points[0], points[9]), distance(points[5], points[17]), 0.025);
      const category = result.gestures && result.gestures[index] && result.gestures[index][0];
      const labels = result.handedness || result.handednesses;
      const handedness = labels && labels[index] && labels[index][0];
      return {
        points, palm, scale, tipX: landmarks[8].x, palmX: palm.x / aspect,
        label: handedness && handedness.score >= 0.7 ? handedness.categoryName : '',
        gesture: category && Number.isFinite(category.score) ? category.categoryName : '',
        score: category && Number.isFinite(category.score) ? category.score : 0
      };
    }).filter(Boolean);
  }

  function fingerExtension(hand, mcp, pip, dip, tip) {
    const p = hand.points;
    const path = distance(p[mcp], p[pip]) + distance(p[pip], p[dip]) + distance(p[dip], p[tip]);
    const reach = distance(p[mcp], p[tip]) / hand.scale;
    const straightness = distance(p[mcp], p[tip]) / Math.max(path, 0.0001);
    const outward = (distance(p[tip], p[0]) - distance(p[pip], p[0])) / hand.scale;
    return {
      strong: path > hand.scale * 0.25 && reach > 0.35 && straightness > 0.76 && outward > 0.045,
      loose: path > hand.scale * 0.22 && reach > 0.28 && straightness > 0.65 && outward > -0.035
    };
  }

  function isPointing(hand) {
    if (hand.scale < 0.035 || isVictory(hand)) return false;
    const index = fingerExtension(hand, 5, 6, 7, 8);
    const middle = fingerExtension(hand, 9, 10, 11, 12);
    const ring = fingerExtension(hand, 13, 14, 15, 16);
    const pinky = fingerExtension(hand, 17, 18, 19, 20);
    const foldedOthers = [middle, ring, pinky].filter(finger => !finger.loose).length;
    // A useful model label can support a slightly bent/foreshortened index, but
    // an actually extended middle finger still excludes a V or an open palm.
    const modelSupport = hand.gesture === 'Pointing_Up' && hand.score >= 0.45;
    return !middle.strong && foldedOthers >= 2 && (index.strong || (index.loose && modelSupport));
  }

  function isVictory(hand) {
    if (hand.scale < 0.035) return false;
    const index = fingerExtension(hand, 5, 6, 7, 8);
    const middle = fingerExtension(hand, 9, 10, 11, 12);
    const ring = fingerExtension(hand, 13, 14, 15, 16);
    const pinky = fingerExtension(hand, 17, 18, 19, 20);
    // Two extended fingers and two folded fingers identify the V regardless of
    // handedness or screen rotation. The thumb may be tucked or extended.
    if (ring.loose || pinky.loose || distance(hand.points[8], hand.points[12]) < hand.scale * 0.15) return false;
    const geometry = index.strong && middle.strong;
    const modelSupported = hand.gesture === 'Victory' && hand.score >= 0.45 && index.loose && middle.loose;
    return geometry || modelSupported;
  }

  function isOpenPalm(hand) {
    if (hand.scale < 0.035 || isPointing(hand)) return false;
    const fingers = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]
      .map(indices => fingerExtension(hand, ...indices));
    // An actual four/five-finger palm includes an extended index. Three raised
    // fingers beside a curled index are not a palm command.
    if (!fingers[0].loose) return false;
    const strong = fingers.filter(finger => finger.strong).length;
    const loose = fingers.filter(finger => finger.loose).length;
    const spread = distance(hand.points[8], hand.points[20]) / hand.scale;
    const geometry = strong >= 3 && loose >= 3 && spread >= 0.35;
    const modelSupported = hand.gesture === 'Open_Palm' && hand.score >= 0.45 && loose >= 3;
    return geometry || modelSupported;
  }

  function palmDirection(hand) {
    const p = hand.points;
    const knuckles = average([5, 9, 13, 17].map(i => p[i]));
    const tips = average([8, 12, 16, 20].map(i => p[i]));
    const vector = (a, b) => {
      const x = b.x - a.x, y = b.y - a.y, length = Math.hypot(x, y);
      return { x: x / Math.max(length, 0.0001), y: y / Math.max(length, 0.0001), length };
    };
    const palm = vector(p[0], knuckles), reach = vector(p[0], tips), fingers = vector(knuckles, tips);
    const ambiguous = { direction: 'sideways', axis: null };
    // Work in aspect-correct image coordinates: image top is negative Y.
    // Both the palm and fingers must have a meaningful, agreeing projection.
    if (palm.length < hand.scale * 0.3 || reach.length < hand.scale * 0.65 || fingers.length < hand.scale * 0.28) return ambiguous;
    if (palm.x * reach.x + palm.y * reach.y < 0.6 || fingers.x * reach.x + fingers.y * reach.y < 0.45) return ambiguous;
    const combined = { x: palm.x * 0.35 + reach.x * 0.65, y: palm.y * 0.35 + reach.y * 0.65 };
    const length = Math.hypot(combined.x, combined.y);
    const axis = { x: combined.x / length, y: combined.y / length };
    const palmWidth = Math.abs((p[17].x - p[5].x) * axis.y - (p[17].y - p[5].y) * axis.x);
    // A nearly edge-on palm can still have long fingers in the image. Its
    // cross-palm projection is too narrow to choose an UP/DOWN command safely.
    if (palmWidth < palm.length * 0.32) return { direction: 'sideways', axis };
    // A generous vertical cone leaves a neutral band around horizontal hands.
    const up = axis.y <= -0.55 && palm.y <= -0.25 && fingers.y <= -0.35;
    const down = axis.y >= 0.55 && palm.y >= 0.25 && fingers.y >= 0.35;
    return { direction: up ? 'up' : down ? 'down' : 'sideways', axis };
  }

  function fingerHeartState(hand, wasConfirmed) {
    const p = hand.points, scale = hand.scale;
    if (scale < 0.035) return 0;
    // The three long fingers are curled. This excludes an index/middle V and
    // an open hand even when the model happens to call it Pointing_Up.
    for (const indices of [[9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]) {
      if (fingerExtension(hand, ...indices).loose) return 0;
    }
    const indexReach = distance(p[5], p[8]);
    const indexPath = distance(p[5], p[6]) + distance(p[6], p[7]) + distance(p[7], p[8]);
    if (indexReach < scale * 0.40 || indexReach / Math.max(indexPath, 0.0001) < 0.54 ||
        distance(p[8], p[0]) - distance(p[5], p[0]) < scale * 0.25 ||
        distance(p[7], p[8]) < scale * 0.08) return 0;
    // A briefly hidden thumb may preserve guidance for an existing candidate,
    // but cannot establish a heart or advance its hold by itself.
    if (!p[4]) return -1;
    const ux = (p[8].x - p[5].x) / indexReach, uy = (p[8].y - p[5].y) / indexReach;
    const thumbProgress = ((p[4].x - p[5].x) * ux + (p[4].y - p[5].y) * uy) / indexReach;
    const tipGap = distance(p[4], p[8]) / scale;
    if (thumbProgress < (wasConfirmed ? 0.50 : 0.56) || thumbProgress > 1.75 || tipGap > 0.95) return 0;
    // An almost formed heart takes priority over pointer motion, so bringing
    // the tips together never accidentally winds the ribbon or plays melody.
    if (![1, 2, 3, 4].every(index => p[index])) return 1;
    const thumbReach = distance(p[2], p[4]) / scale;
    const thumbLift = (distance(p[4], p[0]) - distance(p[2], p[0])) / scale;
    const reliableThumb = thumbReach >= 0.30 && thumbLift >= 0.12 &&
      distance(p[1], p[2]) >= scale * 0.05 && distance(p[2], p[3]) >= scale * 0.08 &&
      distance(p[3], p[4]) >= scale * 0.10;
    // Palm-relative distances and index-axis progress work for either hand,
    // mirrored cameras and tilted poses. Touching, a small V and a light cross
    // are accepted; no exact intersection or screen-up direction is required.
    const joined = tipGap <= (wasConfirmed ? 0.82 : 0.72) &&
      thumbProgress >= (wasConfirmed ? 0.54 : 0.60) && thumbProgress <= 1.50;
    return reliableThumb && joined ? 2 : 1;
  }

  function isClosedFist(hand) {
    const p = hand.points, scale = hand.scale;
    if (scale < 0.035) return false;
    let strong = 0;
    for (const mcp of [5, 9, 13, 17]) {
      const pip = p[mcp + 1], dip = p[mcp + 2], tip = p[mcp + 3];
      const reach = distance(p[mcp], tip) / scale;
      const path = (distance(p[mcp], pip) + distance(pip, dip) + distance(dip, tip)) / scale;
      const straightness = reach / Math.max(path, 0.0001);
      const inward = (distance(tip, p[0]) - distance(pip, p[0])) / scale;
      const beyondKnuckle = (distance(tip, p[0]) - distance(p[mcp], p[0])) / scale;
      // Every long finger must visibly fold back toward the palm. Neither a
      // shortened straight finger nor a classifier label can replace this.
      if (path < 0.22 || inward >= -0.035 || beyondKnuckle > 0.20 || reach > 0.80 || straightness > 0.84) return false;
      if (path >= 0.28 && inward < -0.10 && beyondKnuckle <= 0.12 && reach <= 0.65 && straightness <= 0.75) strong++;
    }
    const modelSupport = hand.gesture === 'Closed_Fist' && hand.score >= 0.45;
    if (strong < (modelSupport ? 2 : 3)) return false;
    // A tucked thumb is often hidden behind the fingers. It is only a veto
    // when its visible, plausible distal chain is clearly extended outside
    // the fist. A lone estimated thumb tip must not reject a natural grip.
    if (p[2] && p[3] && p[4]) {
      const first = distance(p[2], p[3]) / scale, last = distance(p[3], p[4]) / scale;
      const reach = distance(p[2], p[4]) / scale;
      const straightness = reach / Math.max(first + last, 0.0001);
      const knuckles = [5, 9, 13, 17];
      const outline = Math.max(...knuckles.map(i => distance(p[i], p[0])));
      const tipOutside = (distance(p[4], p[0]) - outline) / scale;
      const tipAway = Math.min(...knuckles.map(i => distance(p[4], p[i]))) / scale;
      const lift = (distance(p[4], p[0]) - distance(p[2], p[0])) / scale;
      if (first >= 0.08 && last >= 0.10 && reach > 0.45 && straightness > 0.72 &&
          ((tipOutside > 0.15 && lift > 0.28) || (tipAway > 0.60 && lift > 0.18))) return false;
    }
    return true;
  }

  function bounds(points) {
    const xs = points.map(point => point.x), ys = points.map(point => point.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    return { width: maxX - minX, height: maxY - minY, center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 } };
  }

  function indexPointsUp(hand) {
    const base = hand.points[5], tip = hand.points[8];
    return tip.y - base.y <= -distance(base, tip) * 0.5;
  }

  function horizontalMotion(history, previous, point, now, scale) {
    const inactive = { horizontal: false, completed: false };
    if (!previous) return inactive;
    const dt = (now - previous.time) / 1000;
    if (dt <= 0 || dt > OBSERVATION_GAP / 1000) return inactive;
    const speedX = Math.abs(point.x - previous.x) / dt, speedY = Math.abs(point.y - previous.y) / dt;
    if (speedX < 0.035 || speedX > 2.8 || speedY > speedX * 0.55 + 0.015) return inactive;
    const points = history[history.length - 1] === point ? history : history.concat(point);
    const minimumSpan = Math.max(0.055, scale * 0.28);
    let horizontal = false;
    // Look for a recent horizontal segment so changing from vertical motion
    // does not require discarding an entire earlier gesture window first.
    for (let start = 0; start <= points.length - 2; start++) {
      const segment = points.slice(start), box = bounds(segment);
      if (box.width < 0.035 || box.height > Math.max(0.025, box.width * 0.4)) continue;
      horizontal = true;
      if (segment.length < 3 || now - segment[0].time < 300 || box.width < minimumSpan) continue;
      let origin = segment[0].x, extreme = origin, direction = 0;
      for (const sample of segment) {
        if (!direction) {
          if (Math.abs(sample.x - origin) >= minimumSpan * 0.55) { direction = Math.sign(sample.x - origin); extreme = sample.x; }
        } else if ((sample.x - extreme) * direction > 0) extreme = sample.x;
        else if ((extreme - sample.x) * direction >= Math.max(0.025, minimumSpan * 0.35)) {
          return { horizontal: true, completed: true };
        }
      }
    }
    return { horizontal, completed: false };
  }

  function hasVerticalReversal(points) {
    let start = points[0].y, extreme = start, direction = 0;
    for (const point of points) {
      if (!direction) {
        if (Math.abs(point.y - start) >= 0.035) { direction = Math.sign(point.y - start); extreme = point.y; }
      } else if ((point.y - extreme) * direction > 0) extreme = point.y;
      else if ((extreme - point.y) * direction >= 0.025) {
        if (Math.abs(extreme - start) >= 0.05) return true;
        start = extreme; extreme = point.y; direction *= -1;
      }
    }
    return false;
  }

  function verticalIntensity(history, previous, point, now) {
    const recent = history.filter(sample => now - sample.time <= 1600);
    if (!previous || recent.length < 3 || now - recent[0].time < 300) return 0;
    const dt = (now - previous.time) / 1000;
    if (dt <= 0 || dt > OBSERVATION_GAP / 1000) return 0;
    const box = bounds(recent);
    // Natural waving drifts sideways a little. Horizontal gestures still fail
    // the dominance test, while a first index stroke receives gentle feedback.
    if (box.height < 0.035 || box.width > Math.max(0.035, box.height * 0.58)) return 0;
    const returned = hasVerticalReversal(recent);
    const velocitySamples = recent.filter(sample => now - sample.time <= 450);
    const first = velocitySamples.length >= 2 ? velocitySamples[0] : previous;
    const elapsed = (now - first.time) / 1000;
    if (elapsed <= 0) return 0;
    const verticalSpeed = Math.abs(point.y - first.y) / elapsed;
    const horizontalSpeed = Math.abs(point.x - first.x) / elapsed;
    if (verticalSpeed < 0.025 || verticalSpeed > 2.8 || horizontalSpeed > verticalSpeed * 0.7 + 0.02) return 0;
    const strength = clamp((verticalSpeed - 0.015) / 0.45, 0, 1);
    return returned ? strength : Math.min(0.24, strength);
  }

  class EventGate {
    constructor() { this.reset(); }
    reset() {
      this.pose = null;
      this.since = 0;
      this.neutralSince = null;
      this.armed = true;
      this.latched = new Set();
      this.releasedSince = new Map();
      this.lastTrigger = new Map();
      this.lastObserved = null;
    }
    interruptHold() {
      this.pose = null;
      this.neutralSince = null;
    }
    update(pose, now, completedRibbon, action, heartReady) {
      // Each effect owns its latch/cooldown. Switching to another clear
      // command must not leave it blocked by a previous effect's armed flag.
      if (this.lastObserved !== null && now - this.lastObserved > OBSERVATION_GAP) this.releasedSince.clear();
      this.lastObserved = now;
      for (const effect of this.latched) {
        if (effect === action) this.releasedSince.delete(effect);
        else {
          if (!this.releasedSince.has(effect)) this.releasedSince.set(effect, now);
          if (now - this.releasedSince.get(effect) >= 500) { this.latched.delete(effect); this.releasedSince.delete(effect); }
        }
      }
      this.armed = !action || !this.latched.has(action);
      if (!pose) {
        if (this.neutralSince === null) this.neutralSince = now;
        if (now - this.neutralSince >= 500) this.pose = null;
        return null;
      }
      if (this.neutralSince !== null) {
        const unobserved = now - this.neutralSince;
        if (unobserved > 400) this.pose = null;
        else this.since += unobserved;
      }
      this.neutralSince = null;
      if (pose !== this.pose) { this.pose = pose; this.since = now; }
      const event = pose === 'heart' && heartReady && now - this.since >= HEART_HOLD ? 'heart' :
        pose === 'bell' ? 'bell' :
        pose === 'fireworks' ? 'fireworks' :
        pose === 'pointing' && completedRibbon ? 'ribbon' : null;
      if (!event || this.latched.has(event) || now - (this.lastTrigger.get(event) ?? -Infinity) < 2500) return null;
      this.latched.add(event); this.releasedSince.delete(event);
      this.armed = false; this.lastTrigger.set(event, now);
      return event;
    }
  }

  class StarlightGesturePatterns {
    constructor() { this.reset(); }
    reset() {
      this._tracks = [];
      this._nextId = 1;
      this._lastTime = null;
      this._gate = new EventGate();
      this._palmDirectionSession = null;
      this._heartHandId = null;
      this._heartSeenAt = null;
      this._heartConfirmed = false;
      this._heartSamples = 0;
      this._resetPointer();
    }
    _resetPointer() {
      this._pointerId = null;
      this._path = [];
      this._previousPoint = null;
      this._pointerSeenAt = null;
      this._smoothedX = 0.5;
      this._strength = 0;
    }
    _matchHands(hands, now) {
      const old = this._tracks.filter(track => now - track.time <= OBSERVATION_GAP);
      if (!hands.length) { this._tracks = old; return; }
      // At most two hands: enumerate assignments instead of trusting result-array order.
      let best = { cost: Infinity, pairs: [] };
      const visit = (index, used, pairs, cost) => {
        if (index === hands.length) { if (cost < best.cost) best = { cost, pairs: pairs.slice() }; return; }
        visit(index + 1, used, pairs.concat(-1), cost + 2.5);
        old.forEach((track, oldIndex) => {
          if (used.has(oldIndex)) return;
          const hand = hands[index];
          const separation = distance(hand.palm, track.palm);
          // Handedness can flicker as a pointing hand rotates; position is the stronger cue.
          const labelPenalty = hand.label && track.label && hand.label !== track.label ? 0.45 : 0;
          const pairCost = separation / Math.max((hand.scale + track.scale) / 2, 0.05) + labelPenalty;
          if (pairCost > 2.3 || separation > 0.32) return;
          visit(index + 1, new Set([...used, oldIndex]), pairs.concat(oldIndex), cost + pairCost);
        });
      };
      visit(0, new Set(), [], 0);
      hands.forEach((hand, index) => { hand.id = best.pairs[index] >= 0 ? old[best.pairs[index]].id : this._nextId++; });
      this._tracks = hands.map(hand => ({ id: hand.id, label: hand.label, palm: hand.palm, scale: hand.scale, time: now }));
    }
    _observePalmAbsence(hasVisibleHand, now) {
      const palm = this._palmDirectionSession;
      if (!palm) return;
      if (hasVisibleHand) { this._palmDirectionSession = null; return; }
      if (palm.missingSince === null) palm.missingSince = now;
      if (now - palm.lastSeen > OBSERVATION_GAP || now - palm.missingSince > PALM_DROPOUT) this._palmDirectionSession = null;
    }
    _palmOrientation(hand, orientation, now) {
      let palm = this._palmDirectionSession;
      const changed = !palm || palm.id !== hand.id || palm.direction !== orientation.direction ||
        now - palm.lastSeen > OBSERVATION_GAP || (palm.missingSince !== null && now - palm.missingSince > PALM_DROPOUT);
      if (changed) {
        palm = this._palmDirectionSession = { id: hand.id, direction: orientation.direction, held: 0,
          lastSeen: now, missingSince: null, previousAxis: orientation.axis, anchorAxis: orientation.axis };
      }
      const angle = (a, b) => a && b ? Math.acos(clamp(a.x * b.x + a.y * b.y, -1, 1)) : 0;
      const dt = (now - palm.lastSeen) / 1000;
      const rotating = !changed && orientation.axis && (
        angle(orientation.axis, palm.anchorAxis) > 0.22 ||
        (dt > 0 && angle(orientation.axis, palm.previousAxis) / dt > 1.5));
      if (rotating || orientation.direction === 'sideways') {
        palm.held = 0; palm.anchorAxis = orientation.axis;
      } else if (!changed && palm.missingSince === null) {
        palm.held = Math.min(PALM_DOWN_HOLD, palm.held + now - palm.lastSeen);
      }
      // Missing observations emit no snow and never advance a pending hold.
      palm.lastSeen = now; palm.missingSince = null; palm.previousAxis = orientation.axis;
      return { changed, rotating: Boolean(rotating), active: palm.held >= PALM_DOWN_HOLD };
    }
    _pointingMotion(hand, now) {
      if (this._pointerId !== hand.id) { this._resetPointer(); this._pointerId = hand.id; }
      this._pointerSeenAt = now;
      const point = { x: hand.points[8].x, y: hand.points[8].y, time: now };
      const previous = this._previousPoint;
      const dt = previous ? (now - previous.time) / 1000 : 0;
      if (previous && (dt <= 0 || dt > OBSERVATION_GAP / 1000 || distance(point, previous) / dt > 2.8)) this._path = [];
      this._previousPoint = point;
      this._smoothedX += (clamp(1 - hand.tipX, 0, 1) - this._smoothedX) * 0.4;
      this._path = this._path.filter(sample => now - sample.time <= MOTION_WINDOW).slice(-79);
      if (!this._path.length || distance(point, this._path[this._path.length - 1]) >= 0.006) this._path.push(point);
      const ribbon = indexPointsUp(hand) ? horizontalMotion(this._path, previous, point, now, hand.scale) : { horizontal: false, completed: false };
      const strength = ribbon.horizontal ? 0 : verticalIntensity(this._path, previous, point, now);
      this._strength = strength > 0 ? this._strength + (strength - this._strength) * 0.4 : 0;
      return { ribbon: ribbon.completed, horizontal: ribbon.horizontal, strength: this._strength, x: this._smoothedX };
    }
    update(result, now, aspect = 4 / 3) {
      if (!Number.isFinite(now)) return { trigger: null, mode: 'idle', handCount: 0, x: 0.5, melodyStrength: 0, snowStrength: 0 };
      if (this._lastTime !== null && now <= this._lastTime) this.reset();
      else if (this._lastTime !== null && now - this._lastTime > OBSERVATION_GAP) {
        this._gate.interruptHold();
        this._palmDirectionSession = null;
        this._heartHandId = null;
        this._heartSamples = 0;
        this._heartConfirmed = false;
      }
      this._lastTime = now;
      const hands = describeHands(result || {}, Number.isFinite(aspect) && aspect > 0 ? clamp(aspect, 0.5, 2.5) : 4 / 3);
      this._matchHands(hands, now);
      const single = hands.length === 1 ? hands[0] : null;
      let heartState = single ? fingerHeartState(single,
        this._heartHandId === single.id && this._heartConfirmed) : 0;
      const thumbHidden = heartState === -1;
      if (thumbHidden) heartState = this._heartHandId === single.id && this._heartSeenAt !== null &&
        now - this._heartSeenAt <= 450 ? 1 : 0;
      if (heartState) {
        if (this._heartHandId !== single.id) {
          this._gate.interruptHold();
          this._heartSamples = 0;
        }
        this._heartHandId = single.id;
        if (!thumbHidden) this._heartSeenAt = now;
        this._heartSamples = heartState === 2 ? this._heartSamples + 1 : 0;
        this._heartConfirmed = heartState === 2;
      } else {
        this._heartHandId = null; this._heartSeenAt = null;
        this._heartSamples = 0; this._heartConfirmed = false;
      }
      const closedFist = single && !heartState && isClosedFist(single);
      const openPalm = single && !heartState && !closedFist && isOpenPalm(single);
      if (!openPalm) this._observePalmAbsence(hands.length > 0, now);
      let pose = hands.length ? 'hands' : null, mode = hands.length ? 'hands' : 'idle', action = null;
      let x = 0.5, melodyStrength = 0, snowStrength = 0, ribbon = false;
      // Both a formed finger-heart and its near-tip candidate own the pointer
      // while the user brings thumb and index together. Only the formed pose
      // advances the hold; a candidate just shows the same helpful guidance.
      if (heartState) {
        pose = heartState === 2 ? 'heart' : 'heart-candidate'; mode = 'heart'; action = 'heart';
        x = clamp(1 - single.palmX, 0, 1); this._resetPointer();
      }
      else if (closedFist) {
        pose = 'bell'; mode = 'bell'; action = 'bell';
        x = clamp(1 - single.palmX, 0, 1); this._resetPointer();
      }
      else if (hands.length === 1 && isPointing(hands[0])) {
        pose = 'pointing'; action = 'ribbon';
        const motion = this._pointingMotion(hands[0], now);
        ribbon = motion.ribbon; x = motion.x; melodyStrength = motion.strength;
        mode = motion.horizontal ? 'ribbon' : melodyStrength > 0 ? 'melody' : 'pointing';
      } else {
        // A brief detection dropout produces zero output but can retain a
        // coherent observed motion trajectory. Another visible pose clears it.
        if (hands.length || this._pointerSeenAt === null || now - this._pointerSeenAt > 450) this._resetPointer();
        if (openPalm) {
          const orientation = palmDirection(hands[0]);
          const hold = this._palmOrientation(hands[0], orientation, now);
          x = clamp(1 - hands[0].palmX, 0, 1);
          if (orientation.direction === 'up') {
            mode = 'palm-up'; pose = 'fireworks'; action = 'fireworks';
          } else {
            if (orientation.direction === 'down') {
              mode = hold.active ? 'snow' : 'palm-down';
              snowStrength = hold.active ? 1 : 0;
              pose = 'palm-down';
            } else { mode = 'palm-sideways'; pose = 'palm-sideways'; }
          }
        }
      }
      const trigger = this._gate.update(pose, now, ribbon, action, this._heartSamples >= 3);
      if (trigger) { melodyStrength = 0; snowStrength = 0; }
      if (trigger === 'ribbon') this._path = [];
      return { trigger, mode, handCount: hands.length, x, melodyStrength, snowStrength, needsRelease: !this._gate.armed };
    }
  }

  global.StarlightGesturePatterns = StarlightGesturePatterns;
  if (typeof module !== 'undefined' && module.exports) module.exports = StarlightGesturePatterns;
})(typeof window !== 'undefined' ? window : globalThis);
