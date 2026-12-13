const STAGGER_MS = 70;
const MAX_STAGGER_STEPS = 6;
const REVEAL_FALLBACK_MS = 1600;

declare global {
    interface Window {
        __motionReady?: boolean;
    }
}

const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
).matches;
const finePointer = window.matchMedia(
    "(hover: hover) and (pointer: fine)",
).matches;

// Al terminar, se quitan los atributos para que el elemento vuelva a sus
// propias transiciones (hover, focus) sin la animación de entrada encima.
const cleanUp = (element: HTMLElement) => {
    element.removeAttribute("data-reveal");
    element.removeAttribute("data-reveal-group");
    element.removeAttribute("data-revealed");
    element.style.removeProperty("--reveal-delay");
};

const reveal = (element: HTMLElement) => {
    const items = element.hasAttribute("data-reveal-group")
        ? Array.from(element.children).filter(
              (child): child is HTMLElement => child instanceof HTMLElement,
          )
        : [element];

    items.forEach((item, index) => {
        const step = Math.min(index, MAX_STAGGER_STEPS);
        item.style.setProperty("--reveal-delay", `${step * STAGGER_MS}ms`);
    });

    element.setAttribute("data-revealed", "");

    const lastDelay = Math.min(items.length - 1, MAX_STAGGER_STEPS) * STAGGER_MS;
    window.setTimeout(() => {
        items.forEach((item) => item.style.removeProperty("--reveal-delay"));
        cleanUp(element);
    }, REVEAL_FALLBACK_MS + lastDelay);
};

const setUpReveal = () => {
    const targets = document.querySelectorAll<HTMLElement>(
        "[data-reveal], [data-reveal-group]",
    );
    if (targets.length === 0) return;

    if (!("IntersectionObserver" in window)) {
        targets.forEach(reveal);
        return;
    }

    const observer = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                observer.unobserve(entry.target);
                reveal(entry.target as HTMLElement);
            });
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );

    targets.forEach((target) => observer.observe(target));
};

// Una luz suave que sigue al puntero. Se escribe el transform directamente
// en el elemento para no recalcular estilos de toda el área.
const setUpSpotlights = () => {
    if (!finePointer || prefersReducedMotion) return;

    document
        .querySelectorAll<HTMLElement>("[data-spotlight-area]")
        .forEach((area) => {
            const light = area.querySelector<HTMLElement>("[data-spotlight]");
            if (!light) return;

            let targetX = 0;
            let targetY = 0;
            let currentX = 0;
            let currentY = 0;
            let frame = 0;

            const tick = () => {
                currentX += (targetX - currentX) * 0.14;
                currentY += (targetY - currentY) * 0.14;
                light.style.transform = `translate3d(${currentX}px, ${currentY}px, 0)`;
                const settled =
                    Math.abs(targetX - currentX) < 0.5 &&
                    Math.abs(targetY - currentY) < 0.5;
                frame = settled ? 0 : requestAnimationFrame(tick);
            };

            area.addEventListener("pointerenter", (event) => {
                const rect = area.getBoundingClientRect();
                currentX = targetX = event.clientX - rect.left;
                currentY = targetY = event.clientY - rect.top;
                light.style.opacity = "1";
                tick();
            });

            area.addEventListener("pointermove", (event) => {
                const rect = area.getBoundingClientRect();
                targetX = event.clientX - rect.left;
                targetY = event.clientY - rect.top;
                if (!frame) frame = requestAnimationFrame(tick);
            });

            area.addEventListener("pointerleave", () => {
                light.style.opacity = "0";
            });
        });
};

const setUpHeader = () => {
    const header = document.querySelector<HTMLElement>("[data-site-header]");
    if (!header) return;

    let ticking = false;
    const update = () => {
        header.toggleAttribute("data-scrolled", window.scrollY > 8);
        ticking = false;
    };

    window.addEventListener(
        "scroll",
        () => {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(update);
        },
        { passive: true },
    );
    update();
};

setUpReveal();
setUpSpotlights();
setUpHeader();
window.__motionReady = true;

export {};
