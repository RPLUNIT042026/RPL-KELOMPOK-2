// Slider iklan di beranda: ganti otomatis tiap 5 detik.
(function () {
  const root = document.querySelector(".hero-slider");
  if (!root) return;
  const slides = [...root.querySelectorAll(".slide")];
  const dots = root.querySelector(".slide-dots");
  let current = 0;
  const show = (index) => {
    current = (index + slides.length) % slides.length;
    slides.forEach((slide, i) => {
      slide.classList.toggle("active", i === current);
      dots.children[i].classList.toggle("active", i === current);
    });
  };
  slides.forEach((_, i) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.setAttribute("aria-label", `Iklan ${i + 1}`);
    dot.addEventListener("click", () => show(i));
    dots.appendChild(dot);
  });
  root.querySelectorAll("[data-slide]").forEach((button) =>
    button.addEventListener("click", () => show(current + Number(button.dataset.slide))));
  show(0);
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  setInterval(() => { if (!still && !root.matches(":hover, :focus-within")) show(current + 1); }, 5000);
})();
