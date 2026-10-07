import { projects } from "./projects.js";

const menuToggle = document.querySelector(".menu-toggle");
const navigation = document.querySelector("#navigation");

function closeMenu() {
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Open navigation");
  navigation.classList.remove("is-open");
}

menuToggle.addEventListener("click", () => {
  const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
  menuToggle.setAttribute("aria-expanded", String(!isOpen));
  menuToggle.setAttribute("aria-label", isOpen ? "Open navigation" : "Close navigation");
  navigation.classList.toggle("is-open", !isOpen);
});

navigation.addEventListener("click", (event) => {
  if (event.target.closest("a")) closeMenu();
});

document.addEventListener("click", (event) => {
  if (!navigation.contains(event.target) && !menuToggle.contains(event.target)) closeMenu();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") {
    closeMenu();
    menuToggle.focus();
  }
});

const desktopQuery = matchMedia("(min-width: 761px)");
desktopQuery.addEventListener("change", closeMenu);

const dialog = document.querySelector("#project-dialog");
const closeDialogButton = dialog.querySelector(".dialog-close");
let projectTrigger;

document.querySelectorAll("[data-project]").forEach((button) => {
  button.addEventListener("click", () => {
    const project = projects[button.dataset.project];
    if (!project) {
      console.error(`Project details are missing for "${button.dataset.project}".`);
      return;
    }
    projectTrigger = button;
    document.querySelector("#dialog-title").textContent = project.title;
    document.querySelector("#dialog-category").textContent = project.category;
    document.querySelector("#dialog-summary").textContent = project.summary;
    document.querySelector("#dialog-role").textContent = project.role;
    document.querySelector("#dialog-purpose").textContent = project.purpose;
    document.querySelector("#dialog-note").textContent = project.note;
    const links = document.querySelector("#dialog-links");
    links.replaceChildren();
    if (project.link) {
      const link = document.createElement("a");
      link.className = "button button-primary";
      link.href = project.link.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `${project.link.label} ↗`;
      link.setAttribute("aria-label", `${project.link.label} (opens in a new tab)`);
      links.append(link);
    }
    dialog.showModal();
    document.body.classList.add("dialog-open");
    closeDialogButton.focus();
  });
});

closeDialogButton.addEventListener("click", () => dialog.close());
dialog.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    dialog.close();
  }
});
dialog.addEventListener("click", (event) => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});
dialog.addEventListener("close", () => {
  document.body.classList.remove("dialog-open");
  projectTrigger?.focus();
});

const navigationLinks = [...navigation.querySelectorAll('a[href^="#"]')];
const sectionObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    navigationLinks.forEach((link) => {
      if (link.hash === `#${entry.target.id}`) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
}, { rootMargin: "-15% 0px -65% 0px" });
document.querySelectorAll("main section[id]").forEach((section) => sectionObserver.observe(section));

document.querySelector("#copy-email").addEventListener("click", async () => {
  const status = document.querySelector("#copy-status");
  status.textContent = "Copying email…";
  try {
    if (!navigator.clipboard) throw new Error("Clipboard access is unavailable in this browser.");
    await navigator.clipboard.writeText("firofame@gmail.com");
    status.textContent = "Email copied. Let’s start a conversation.";
  } catch (error) {
    console.warn("Could not copy email address:", error);
    status.textContent = "Couldn’t copy automatically. Select firofame@gmail.com to copy, or use Say hello.";
  }
});

document.querySelector("#year").textContent = String(new Date().getFullYear());
