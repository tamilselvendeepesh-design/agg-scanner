// Movement, built on GSAP and Lenis. Each effect is skipped if the phone asks for
// less motion or the library did not load, so the app works the same without them.
const calm = () => !window.gsap || matchMedia("(prefers-reduced-motion: reduce)").matches;
const lenis = window.Lenis && new Lenis({ autoRaf: true });
let beam;

export const toTop = () => { lenis?.scrollTo(0, { immediate: true, force: true }); scrollTo(0, 0); };

export function enter(targets) {
  if (!calm()) gsap.from(targets, { y: 18, autoAlpha: 0, duration: .45, stagger: .035, ease: "power3.out", clearProps: "all" });
}

export function pop(targets) {
  if (!calm()) gsap.from(targets, { scale: 0, duration: .5, stagger: .05, delay: .2, ease: "back.out(2.5)", clearProps: "all" });
}

// The light that sweeps the photo while it is being read.
export function sweep(on) {
  beam?.kill();
  beam = on && !calm() ? gsap.fromTo("#beam", { y: 0 },
    { y: () => document.getElementById("frame").clientHeight + 90, duration: 1.7, ease: "sine.inOut", repeat: -1, repeatDelay: .15 }) : undefined;
}

// Home screen: the aurora drifts, the sheet swings in and its ticks draw themselves.
export function hero() {
  if (calm()) return;
  gsap.fromTo("#aurora span", { xPercent: -14 }, { xPercent: 14, duration: 16, ease: "sine.inOut", repeat: -1, yoyo: true });
  gsap.timeline({ defaults: { ease: "power3.out" } })
    .from("#pick h2", { y: 40, autoAlpha: 0, duration: .8 })
    .from(".sheet", { y: 90, rotationY: -75, autoAlpha: 0, duration: 1.1 }, "<.1")
    .from(".go > *", { y: 24, autoAlpha: 0, duration: .6, stagger: .08, clearProps: "all" }, "<.35")
    .from(".sheet path", { strokeDashoffset: 1, duration: .35, stagger: .18 }, "<.2")
    .to(".sheet", { y: -9, duration: 2.6, ease: "sine.inOut", repeat: -1, yoyo: true });
}
