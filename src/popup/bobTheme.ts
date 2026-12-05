// Shared look for the popup's own screens (setup + recommendations), matching
// the team's hand-drawn art: cream cards with dark outlines, Bob, playful headings.
// Big, easy-to-hit choices: many users move the pointer with their head.

export const FUN_FONT = '"Chalkboard SE", "Comic Sans MS", "Comic Neue", "Segoe Print", "Marker Felt", cursive'

export const BOB_CSS = `
.bob-screen { padding: 8px 12px 12px; font: 14px/1.4 -apple-system, "Segoe UI", system-ui, sans-serif; color: #2b2112; }
.bob-card { position: relative; background: #fff8e6; border: 3px solid #3b2a10; border-radius: 18px; box-shadow: 0 5px 0 #7fd27f, 0 8px 18px rgba(0,0,0,.18); padding: 44px 14px 12px; margin-top: 38px; }
.bob-head { position: absolute; left: 50%; top: -42px; transform: translateX(-50%); width: 100px; height: auto; }
.bob-title { font: 700 23px/1.15 ${FUN_FONT}; color: #0b2f6b; text-align: center; margin: 0 0 4px; }
.bob-sub { text-align: center; color: #5b4a2b; margin: 0 0 10px; }
.bob-label { display: block; font: 700 14px ${FUN_FONT}; color: #0b2f6b; margin: 10px 0 4px; }
.bob-choices { display: flex; flex-direction: column; gap: 8px; }
.bob-choice { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 6px 12px; border: 2px solid #3b2a10; border-radius: 12px; background: #fff; cursor: pointer; font: 600 14px -apple-system, "Segoe UI", system-ui, sans-serif; color: #2b2112; }
.bob-choice:hover { background: #fffbe9; }
.bob-choice[aria-pressed="true"] { background: #ffe58a; box-shadow: inset 0 -3px 0 #f2c94c; }
.bob-box { width: 22px; height: 22px; flex: none; border: 2px solid #3b2a10; border-radius: 6px; background: #fff; display: flex; align-items: center; justify-content: center; font: 900 15px sans-serif; color: #16a34a; }
.bob-text { width: 100%; box-sizing: border-box; min-height: 54px; resize: vertical; border: 2px solid #3b2a10; border-radius: 12px; padding: 8px 10px; font: 14px -apple-system, "Segoe UI", system-ui, sans-serif; background: #fff; color: #2b2112; }
.bob-go { all: unset; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 8px; width: 180px; aspect-ratio: 420 / 147; margin: 10px auto 0; padding-top: 4%; cursor: pointer; background: url(/ui/go.png) center / 100% 100% no-repeat; font: 700 20px ${FUN_FONT}; color: #173d12; }
.bob-go[aria-disabled="true"] { filter: grayscale(.6); opacity: .7; cursor: default; }
.bob-skip { all: unset; display: block; margin: 6px auto 0; color: #0b2f6b; font-weight: 600; text-decoration: underline; cursor: pointer; padding: 4px 8px; }
.bob-thinking { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 16px; font: 700 16px ${FUN_FONT}; color: #0b2f6b; }
.bob-thinking img { width: 46px; animation: bob-bounce .9s ease-in-out infinite; }
@keyframes bob-bounce { 50% { transform: translateY(-6px) } }
.bob-error { margin-top: 12px; padding: 8px 10px; border: 2px solid #b91c1c; border-radius: 10px; background: #fef2f2; color: #7f1d1d; }
.bob-summary { background: #fff; border: 2px dashed #e0b84a; border-radius: 12px; padding: 8px 10px; margin: 0 0 6px; font-size: 13px; color: #3b2a10; }
.bob-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 40px; padding: 3px 8px; border-bottom: 1px dashed #e8d8a8; }
.bob-row:last-child { border-bottom: 0; }
.bob-row-name { font-weight: 600; }
.bob-row-hint { display: block; font-size: 11.5px; line-height: 1.25; color: #7a6338; font-weight: 400; }
.bob-switch { all: unset; flex: none; width: 52px; height: 28px; border-radius: 999px; border: 2px solid #3b2a10; background: #e5e7eb; position: relative; cursor: pointer; box-sizing: border-box; }
.bob-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 20px; height: 20px; border-radius: 50%; background: #fff; border: 2px solid #3b2a10; box-sizing: border-box; transition: left .15s; }
.bob-switch[aria-checked="true"] { background: #4ade80; }
.bob-switch[aria-checked="true"]::after { left: 26px; }
.bob-choice:focus-visible, .bob-go:focus-visible, .bob-skip:focus-visible, .bob-switch:focus-visible, .bob-text:focus-visible { outline: 3px solid #f59f00; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .bob-thinking img { animation: none } .bob-switch::after { transition: none } }
`
