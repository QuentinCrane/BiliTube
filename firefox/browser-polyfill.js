// Minimal chrome-to-browser polyfill for Firefox MV3.
// Wraps callback-based chrome.* APIs to return Promises so that
// code written for Chrome's promise-based storage/runtime works in Firefox.
(function () {
  'use strict';
  if (typeof chrome === 'undefined' || chrome.runtime?.getURL('')?.startsWith('moz-extension://') !== true) return;

  function promisify(fn, context) {
    return function (...args) {
      return new Promise((resolve, reject) => {
        fn.call(context, ...args, (result) => {
          const err = chrome.runtime.lastError;
          if (err) reject(new Error(err.message));
          else resolve(result);
        });
      });
    };
  }

  // storage.local.get / set / remove
  if (chrome.storage && chrome.storage.local) {
    const local = chrome.storage.local;
    if (typeof local.get === 'function') {
      const origGet = local.get.bind(local);
      local.get = function (keys) {
        // If called with a callback, behave normally
        if (typeof arguments[arguments.length - 1] === 'function') return origGet(...arguments);
        // Otherwise return a promise
        return promisify(origGet, local)(keys);
      };
    }
    if (typeof local.set === 'function') {
      const origSet = local.set.bind(local);
      local.set = function (items) {
        if (typeof arguments[arguments.length - 1] === 'function') return origSet(...arguments);
        return promisify(origSet, local)(items);
      };
    }
    if (typeof local.remove === 'function') {
      const origRemove = local.remove.bind(local);
      local.remove = function (keys) {
        if (typeof arguments[arguments.length - 1] === 'function') return origRemove(...arguments);
        return promisify(origRemove, local)(keys);
      };
    }
  }

  // runtime.sendMessage
  if (chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
    const origSend = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = function (...args) {
      if (typeof args[args.length - 1] === 'function') return origSend(...args);
      return new Promise((resolve, reject) => {
        origSend(...args, (response) => {
          const err = chrome.runtime.lastError;
          if (err) reject(new Error(err.message));
          else resolve(response);
        });
      });
    };
  }
})();
