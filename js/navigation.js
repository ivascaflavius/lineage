// The Back button and back swipe. While there's something to go back to, one
// extra history entry (the guard) sits on top; Back uses it up instead of
// leaving. On the bare main menu there's no guard, so Back leaves as normal.

// What Back should do. Pure, so every screen can be tested.
export function backAction({ state, dialog, page, aiming, sheet }) {
  if (dialog) return 'close-dialog';
  if (page) return 'close-page';
  if (state === 'PLAYING') return aiming ? 'cancel-aim' : sheet ? 'close-sheet' : 'pause';
  return { PAUSED: 'resume', SUMMARY: 'menu', PLANET_SELECT: 'menu' }[state] || 'exit';
}

// where() describes the screen; act(action) performs one step back.
export function createNavigation({ where, act, history = window.history, target = window, location = window.location }) {
  let guarded = !!history.state?.guard; // still there after a reload
  let removing = false;

  // Call whenever the screen or a dialog changes.
  function refresh() {
    if (removing) return; // popstate will call back
    const wanted = backAction(where()) !== 'exit';
    if (wanted && !guarded) {
      history.pushState({ guard: true }, '');
      guarded = true;
    } else if (!wanted && guarded) {
      removing = true;
      history.back();
    }
  }

  target.addEventListener('popstate', () => {
    guarded = !!history.state?.guard;
    if (removing) {
      removing = false;
      // The entry below may still carry the address of a shared link.
      if (backAction(where()) === 'exit') history.replaceState(history.state, '', location.pathname);
    } else {
      const action = backAction(where());
      if (action !== 'exit') act(action);
    }
    refresh();
  });

  return { refresh };
}
