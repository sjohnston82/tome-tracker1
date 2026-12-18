# Home-screen installation guide

The public `/install` page explains Safari installation on iPhone/iPad and Chrome installation on Android, including menu-name variations and the Open as Web App option. It clearly states that Tome Tracker is intended to be installed and launched from its home-screen icon. Existing users are directed to reuse their account.

Permanent links are on the landing page and in Settings. Mobile browser visits also get a non-blocking reminder with a guide link. The reminder is hidden in standalone mode, including the iOS navigator.standalone signal, and on the guide itself. Not now dismisses it for the current browser session; blocked storage does not break browsing or dismissal. Desktop users are not shown the mobile reminder. No native install event is intercepted, so Chrome’s own installation prompts remain available.

Instructions checked against Apple’s Safari guide (https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios) and Google’s Chrome guide (https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en) on 2026-12-18. Browser labels can vary with OS/browser version. Physical iPhone/Android installation remains a device check after deployment.

Component tests cover mobile browsers, iOS and Android standalone detection, display-mode updates, iPad desktop-style user agents, desktop suppression, guide-page suppression, dismissal and blocked storage. A 390px browser check confirmed the disclaimer, both instruction sections and a single-column layout without horizontal overflow.

Validation on 2026-12-18: all 430 unit/component/auth/schema tests passed, and the production build including TypeScript passed. Database and HTTP suites were not rerun for this guidance/UI-only change. No production access or schema changes.
