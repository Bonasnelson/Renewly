"use client";

/** A link that leans a little towards the mouse. Touch screens and reduced motion get a plain link. */
export function MagneticLink(props: React.ComponentProps<"a">) {
  return (
    <a
      {...props}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const box = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - box.x - box.width / 2;
        const y = event.clientY - box.y - box.height / 2;
        event.currentTarget.style.translate = `${x * 0.2}px ${y * 0.2}px`;
      }}
      onPointerLeave={(event) => {
        event.currentTarget.style.translate = "";
      }}
    />
  );
}
