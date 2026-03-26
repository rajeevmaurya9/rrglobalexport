const revealItems = document.querySelectorAll(".reveal-item");

revealItems.forEach((item, index) => {
  item.style.transitionDelay = `${Math.min(index * 70, 420)}ms`;
});

const revealObserver = new IntersectionObserver(
  (entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) {
        return;
      }

      entry.target.classList.add("reveal-visible");
      observer.unobserve(entry.target);
    });
  },
  {
    threshold: 0.16,
    rootMargin: "0px 0px -40px 0px"
  }
);

revealItems.forEach((item) => {
  if (!item.classList.contains("reveal-visible")) {
    revealObserver.observe(item);
  }
});

const heroSlides = document.querySelectorAll(".hero-slide");
let currentHeroSlide = 0;

function rotateHeroSlides() {
  if (!heroSlides.length) {
    return;
  }

  heroSlides[currentHeroSlide].classList.remove("active");
  currentHeroSlide = (currentHeroSlide + 1) % heroSlides.length;
  heroSlides[currentHeroSlide].classList.add("active");
}

if (heroSlides.length > 1) {
  window.setInterval(rotateHeroSlides, 3000);
}

const customerLoginButton = document.getElementById("customerLoginButton");
const customerDetailsForm = document.getElementById("customerDetailsForm");
const customerDetailsMessage = document.getElementById("customerDetailsMessage");
const customerLogoutButton = document.getElementById("customerLogoutButton");
const customerWelcome = document.getElementById("customerWelcome");

function openCustomerDashboard() {
  customerDetailsForm.hidden = false;
  customerWelcome.hidden = false;
}

function closeCustomerDashboard() {
  customerDetailsForm.hidden = true;
  customerWelcome.hidden = true;
  customerDetailsForm.reset();
  customerDetailsMessage.textContent = "";
  delete customerDetailsMessage.dataset.state;
}

async function handleCustomerDetailsSubmit(event) {
  event.preventDefault();
  customerDetailsMessage.textContent = "Saving your details...";

  const formData = new FormData(customerDetailsForm);
  const payload = {
    name: String(formData.get("name") || "").trim(),
    email: String(formData.get("email") || "").trim(),
    phone: String(formData.get("phone") || "").trim(),
    company: String(formData.get("company") || "").trim(),
    country: String(formData.get("country") || "").trim(),
    productInterest: String(formData.get("productInterest") || "").trim(),
    message: String(formData.get("message") || "").trim()
  };

  try {
    const response = await fetch("/api/customer-details", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const result = await response.json();
    customerDetailsMessage.textContent = result.message || "Details submitted.";
    customerDetailsMessage.dataset.state = response.ok ? "success" : "error";

    if (response.ok) {
      customerDetailsForm.reset();
    }
  } catch (error) {
    customerDetailsMessage.textContent = "Unable to save your details right now.";
    customerDetailsMessage.dataset.state = "error";
  }
}

customerLoginButton.addEventListener("click", openCustomerDashboard);
customerLogoutButton.addEventListener("click", closeCustomerDashboard);
customerDetailsForm.addEventListener("submit", handleCustomerDetailsSubmit);
