// A recording of a page has no mouse pointer in it, so this draws one that
// follows the real pointer events, with a small ring on each press.
(() => {
  if (window.top !== window || window.__pointer) return;
  let el = null,
    x = -100,
    y = -100,
    shown = true;
  function make() {
    if (el && el.isConnected) return el;
    el = document.createElement("div");
    el.id = "studio-pointer";
    el.innerHTML = `
      <svg width="30" height="30" viewBox="0 0 30 30" style="position:absolute;left:-3px;top:-2px;overflow:visible">
        <path d="M4 2.5 4 23.5 9.6 18.4 13.3 27 17 25.4 13.3 17 21 17Z"
              fill="#fff" stroke="#10131c" stroke-width="1.7" stroke-linejoin="round"/>
      </svg>`;
    Object.assign(el.style, {
      position: "fixed",
      left: "0",
      top: "0",
      width: "0",
      height: "0",
      zIndex: "2147483647",
      pointerEvents: "none",
      filter: "drop-shadow(0 2px 3px rgba(0,0,0,.5))",
      willChange: "transform",
    });
    document.documentElement.appendChild(el);
    place();
    return el;
  }
  function place() {
    if (!el) return;
    el.style.transform = `translate(${x}px, ${y}px)`;
    el.style.display = shown ? "block" : "none";
  }
  function ring() {
    if (!shown) return;
    const r = document.createElement("div");
    Object.assign(r.style, {
      position: "fixed",
      left: x - 16 + "px",
      top: y - 16 + "px",
      width: "32px",
      height: "32px",
      borderRadius: "50%",
      border: "2.5px solid rgba(255,255,255,.95)",
      boxShadow: "0 0 0 1.5px rgba(10,132,255,.9), 0 0 14px rgba(10,132,255,.6)",
      zIndex: "2147483646",
      pointerEvents: "none",
      transform: "scale(.35)",
      opacity: "1",
      transition: "transform .42s cubic-bezier(.2,.7,.2,1), opacity .42s ease-out",
    });
    document.documentElement.appendChild(r);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        r.style.transform = "scale(1.25)";
        r.style.opacity = "0";
      }),
    );
    setTimeout(() => r.remove(), 520);
  }
  const follow = (e) => {
    x = e.clientX;
    y = e.clientY;
    make();
    place();
  };
  addEventListener("pointermove", follow, true);
  addEventListener("mousemove", follow, true);
  addEventListener(
    "pointerdown",
    (e) => {
      follow(e);
      ring();
    },
    true,
  );
  window.__pointer = {
    show(on) {
      shown = on;
      make();
      place();
    },
  };
})();
