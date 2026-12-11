/* A portable card snapshot. No accounts, uploads, or cross-device storage. */
(function (global) {
  'use strict';
  var themes = ['forest', 'pink', 'gold'];
  function validate(data) {
    if (!data || Array.isArray(data) || data.v !== 1 || themes.indexOf(data.theme) < 0 ||
        typeof data.snow !== 'boolean' || typeof data.ribbon !== 'boolean' ||
        typeof data.melody !== 'boolean' || typeof data.density !== 'number' ||
        !Number.isFinite(data.density) || data.density < 0.65 || data.density > 1.35) {
      throw new Error('这份贺卡链接不完整，请让送卡的人重新生成。');
    }
    ['recipient', 'sender', 'message'].forEach(function (key) {
      if (typeof data[key] !== 'string' || data[key].length > (key === 'message' ? 150 : 20)) {
        throw new Error('这份贺卡的文字不完整，请让送卡的人重新生成。');
      }
    });
    // Copy only known fields. Device accessibility preferences stay on the device.
    return {theme:data.theme, snow:data.snow, ribbon:data.ribbon, melody:data.melody,
      density:data.density, recipient:data.recipient, sender:data.sender, message:data.message};
  }
  function encode(state) {
    var snapshot = validate(Object.assign({}, state, {v:1}));
    var bytes = new TextEncoder().encode(JSON.stringify(Object.assign({v:1}, snapshot)));
    var binary = Array.from(bytes, function (byte) { return String.fromCharCode(byte); }).join('');
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decode(hash) {
    if (typeof hash !== 'string' || hash.length > 4096 || !/^#card=[A-Za-z0-9_-]+$/.test(hash)) {
      throw new Error('这份贺卡链接不完整，请让送卡的人重新生成。');
    }
    var token = hash.slice(6).replace(/-/g, '+').replace(/_/g, '/');
    token += '='.repeat((4 - token.length % 4) % 4);
    var binary = atob(token);
    var bytes = Uint8Array.from(binary, function (ch) { return ch.charCodeAt(0); });
    return validate(JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes)));
  }
  function editorURL(base) {
    var url = new URL(base);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('请在网站中生成分享链接。');
    url.hash = ''; url.search = '';
    return url.href;
  }
  var api = Object.freeze({
    encode:encode, decode:decode, editorURL:editorURL,
    isSharedHash:function (hash) { return /^#card(?:=|$)/.test(hash); },
    createURL:function (state, base) { return editorURL(base) + '#card=' + encode(state); }
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.StarlightSharing = api;
})(typeof window !== 'undefined' ? window : globalThis);
