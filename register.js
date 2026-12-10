// Ro‘yxatdan o‘tish: hisob "kutilmoqda" holatida yaratiladi, administrator tasdiqlaydi.
const form = document.getElementById("registerForm");
const errorBox = document.getElementById("formError");
const successBox = document.getElementById("formSuccess");
const submitBtn = document.getElementById("submitBtn");
const $ = id => document.getElementById(id);

$("year").textContent = new Date().getFullYear();

function showError(message, fields = []) {
  successBox.classList.add("hidden");
  errorBox.textContent = message;
  errorBox.classList.remove("hidden");
  document.querySelectorAll(".field").forEach(f => f.classList.remove("invalid"));
  fields.forEach(input => input.closest(".field").classList.add("invalid"));
  fields[0]?.focus();
}

form.addEventListener("input", () => {
  errorBox.classList.add("hidden");
  document.querySelectorAll(".field").forEach(f => f.classList.remove("invalid"));
});

fetch("/api/auth/providers", { credentials: "same-origin" })
  .then(r => r.ok ? r.json() : {})
  .then(p => { if (p.google) $("googleBlock").classList.remove("hidden"); })
  .catch(() => {});
$("googleBtn").addEventListener("click", () => { location.href = "/api/auth/google"; });

form.addEventListener("submit", async e => {
  e.preventDefault();
  if (submitBtn.disabled) return;
  const name = $("name").value.trim().replace(/\s+/g, " "), username = $("username").value.trim().toLowerCase();
  const password = $("password").value, role = $("role").value;

  if (name.length < 3) return showError("Ism familiyangizni to‘liq kiriting.", [$("name")]);
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) return showError("Login 3–32 belgidan iborat bo‘lsin: lotin harflari, raqamlar, nuqta, chiziqcha.", [$("username")]);
  if (password.length < 8) return showError("Parol kamida 8 belgidan iborat bo‘lsin.", [$("password")]);
  if (password !== $("password2").value) return showError("Parollar bir xil emas.", [$("password2")]);

  submitBtn.disabled = true;
  submitBtn.textContent = "Yuborilmoqda...";
  try {
    const response = await fetch("/api/register", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, username, password, role })
    }).catch(() => { throw new Error("Server bilan aloqa yo‘q. Keyinroq urinib ko‘ring."); });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "So‘rov yuborilmadi.");
    form.querySelectorAll("input, select").forEach(el => { el.disabled = true; });
    successBox.innerHTML = "So‘rovingiz qabul qilindi. Administrator tasdiqlagach, <a href=\"login.html\">kirish sahifasida</a> login va parolingiz bilan kirishingiz mumkin.";
    successBox.classList.remove("hidden");
    submitBtn.textContent = "Yuborildi ✓";
  } catch (error) {
    submitBtn.disabled = false;
    submitBtn.textContent = "So‘rov yuborish";
    showError(error.message, /login/i.test(error.message) ? [$("username")] : []);
  }
});
