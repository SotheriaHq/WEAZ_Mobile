# Cold startup physical verification (SIT, candidate only)

The mounted test `scripts/test-startup-wordmark.cjs` exercises the actual React startup gate and wordmark with a controlled native splash promise, frame scheduler and UI-animation callback. It cannot attest to Android pixels, Android splash ownership, native compositing, real animation timing or phone process lifecycle.

Use one signed SIT build of the reviewed final combined candidate; record exact APK hash, Android version/model, build identifier, animation accessibility setting and process ID. No production or payment action. Screen-record at 30 fps or higher with visible timestamps; do not capture authentication or personal data. Instrument fixed phase names only (native splash visible, JS layout, hide completed, first trace frame, trace complete/watchdog, first shell layout, overlay removed), monotonic elapsed times, and process ID from a permitted device/debug tooling session. Do not add telemetry, sensitive logging or mandatory permissions to the release.

1. Cold start after process stop, animation enabled, already cached route: native splash displays only the small original purple ink seed, aligned with the first React seed. No fully spelled ARU or attribution before the drawing. The retained SVG starts at one A tip; verify at least two intermediate letter silhouettes, completes the full mark over the original 2.6-second writing sequence and only then reveals **Powered by Soteria Genesis**, with a 900 ms attribution dwell beginning after two committed animation frames. No transient full raster or restart. Record actual on-device duration and supported projection. Font/cache preparation can run concurrently. Heavy routed shell mounts only after attribution dwell; overlay leaves only after both dwell completion and first shell layout.
2. Repeat true cold on normal network and with network unavailable/slow (safe read-only fixture): the trace completes once, the completed vector and attribution remain if local prerequisites are pending, and Loading… distinguishes wait from frozen static screen. Existing readiness/error/recovery behavior is preserved, no repeated trace.
3. With Android animator duration disabled/reduced motion, cold native seed hands off to static full branding and attribution; no forced one-second motion. Verify readable loading and reduced-motion behavior.
4. Warm Home/background/app-switch and Runway→other tab→Runway, same PID: no cold introduction replay and no unwanted scroll/route reset. Test both short and longer background visits.
5. True process death (new PID, e.g. OS memory pressure or approved isolated test stop): next start is a cold intro once; separately verify saved Runway anchor/session restoration on the final combined candidate. Do not equate force-stop or a recents swipe with proven OS process death without process evidence.
6. Capture actual native vs JS phase timing; note if the operating-system splash obscures attribution or drawing, compare physical pixels across the recorded frames, and treat any failed criterion as open. Do not approve from mounted mock evidence alone.

The Expo native splash config targets the existing square seed-only asset in light and dark, with the original 248 dp source width and transparent padding. Android system splash scale, safe-circle alignment, vector masking and attribution dwell still require actual frame inspection on the signed APK. No claim of OS pixels follows from the source test. No provider or account mutations are needed.


## Runway device-performance regression (same signed candidate)

The app uses a single UI-thread touch pager and a separate native accessibility
fallback. Normal vertical and horizontal swipes settle one page; deliberate
fast vertical flings can traverse a second loaded page. Horizontal angle
selection and reduced motion do not gain multi-page fling. Record IDs/titles
before and after, and check reverse swipes, rapid interrupted gestures and
edges. No offset correction/jump after the settled visible page is accepted.

For before/after comparison, use the same physical phone, same display refresh
rate, same existing authorized synthetic content/session, same connection,
and the published baseline 3507f13 then the single reviewed signed candidate.
Without installing another build, capture app-only Android frame stats
(`adb shell dumpsys gfxinfo com.wiez.wiez reset` immediately before a run;
`adb shell dumpsys gfxinfo com.wiez.wiez framestats` immediately after) and
app-only screen video where approved. Record p50/p95/p99 frame duration,
janky/total frames against actual device refresh interval, dropped/blank
frames, and visible snap/correction failures for identical 5 normal + 5 fast
swipe sequences. Repeat after warm tab round-trip and 30-second background.
No fake frame metrics, no pass based on JS mocks, no added production telemetry.
On Android versions where FrameMetrics/Macrobenchmark is unavailable for
the installed signed APK, state the limitation rather than using an unrelated
benchmark or preparing another APK.

Explicit manual pull must obtain a new ranked first-page server response, not
the four-second transport replay of a settled GET or an anchor-pinned request.
A fresh ranking may legitimately retain a high-ranked design when eligible
data did not change. Verify fresh request/session via authorized logs where
available; record actual returned order, no artificial client shuffling.

For low-RAM recovery, settle 4–5 rows deep; record exact visible collection,
warm Market round trip (#3), background via Home, use another app for 30 s,
verify previous PID is gone after app-only process termination, and reopen.
The same authorized collection must be visible after a fresh server eligibility
receipt; no stored media, token or action capability is restored. Repeat in
guest and existing authorized synthetic signed-in session when feasible.
No clearing app data, changing login, unauthorized captures or force-stopping
unrelated apps. A genuinely unavailable anchor is reported, not fabricated.


### Follow-up after c6359d5 physical test
The previously observed cold process recovery passed on the owner phone; keep
that proof separate and repeat it on the next build. A slow-writing onset can
be distinguished from the Android system splash waiting for the JS VM: record
launch request, first visible seed, JS layout/hide acknowledgement (existing
safe performance trace), first non-seed stroke, full mark, full attribution
and first Runway frame. The JS path starts the drawing on the first frame
after native hide; it cannot remove OS/VM startup time before React mounts.
The cold shell is not mounted until the full attribution was committed and
held; verify this on-device rather than inferring presentation from JS timers.
For the fast-release case also test an event where the finger release arrives
before the final onUpdate event and record forward/reverse collection IDs.
A physical frame-level flicker diagnosis remains open: capture same-device
app-only gfxinfo and video across transition edge, correlate existing
scroll settle/correction counter and actual row/media identity. No motion
masking or acceptance from this source change alone.
