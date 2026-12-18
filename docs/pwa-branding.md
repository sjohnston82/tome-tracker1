# PWA identity and loading

The editable app-icon source is `public/icons/tome-app-icon.svg`, with TOME above the book and TRACKER below. The lettering is centered horizontally and within the free space above/below the original-size book. The adaptive variant insets the entire composition to keep the text safe from Android masks. The compact header/loading mark is `public/icons/tome-mark.svg`: a cream open book and muted gold bookmark on forest green, using the app palette. The same mark is used in the navigation and real library/route loading states.

Run `npm run generate:branding` after editing either SVG. This regenerates committed 192/512px icons, the 512px maskable variant, the 180px Apple touch icon, legacy icon URLs, and the multi-frame favicon. No remote image service or new package is needed.

The manifest uses versioned icon paths so browsers can discover the new artwork. Existing name and start URL are preserved to avoid changing the installed app identity. Android generates its native launch screen from the manifest's cream background, title and new icon. iOS uses the Apple touch icon; no device-specific Apple startup images are supplied.

`BrandedLoading` replaces the library's plain initial loading message and is also the Next.js route fallback. It follows saved theme variables, announces its loading state, respects reduced motion, and introduces no minimum display duration or artificial progress percentage. Android's OS-controlled launch screen cannot display these in-page animations.

Validation covers advertised PNG dimensions, the Apple icon, opaque maskable artwork fitting inside Android's 40% safe circle, and actual embedded favicon frames. Desktop and 390px mobile loading layouts were checked in the browser; a physical installed-app launch remains a device check after deployment.

Validation on 2026-12-17: all 383 unit/component/auth/schema tests passed, and the Webpack production build including TypeScript passed. Database/HTTP suites were not rerun for this asset/UI-only change. No production data or configuration was accessed.
