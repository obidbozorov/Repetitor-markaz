// Demo tugmalari maydonlarni to‘ldiradi; login serverda tekshiriladi.
const form = document.getElementById("loginForm");
const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const rememberInput = document.getElementById("remember");
const errorBox = document.getElementById("formError");
const submitBtn = document.getElementById("submitBtn");
const toggleBtn = document.getElementById("togglePassword");

document.getElementById("year").textContent = new Date().getFullYear();

function showError(message, fields = []) {
  errorBox.textContent = message;
  errorBox.className = "form-error";
  document.querySelectorAll(".field").forEach(f => f.classList.remove("invalid"));
  fields.forEach(input => input.closest(".field").classList.add("invalid"));
  form.classList.remove("shake");
  void form.offsetWidth; // animatsiyani qayta ishga tushirish
  form.classList.add("shake");
}

function clearError() {
  errorBox.classList.add("hidden");
  document.querySelectorAll(".field").forEach(f => f.classList.remove("invalid"));
}

function showToast(text) {
  const t = document.getElementById("toast");
  t.textContent = text;
  t.classList.remove("hidden");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => t.classList.add("hidden"), 2800);
}

toggleBtn.addEventListener("click", () => {
  const visible = passwordInput.type === "text";
  passwordInput.type = visible ? "password" : "text";
  toggleBtn.textContent = visible ? "Ko‘rsatish" : "Yashirish";
  toggleBtn.setAttribute("aria-label", visible ? "Parolni ko‘rsatish" : "Parolni yashirish");
  passwordInput.focus();
});

[usernameInput, passwordInput].forEach(input => input.addEventListener("input", clearError));

document.getElementById("forgotBtn").addEventListener("click", () => {
  showToast("Parolni tiklash uchun markaz administratoriga murojaat qiling.");
});

// Google orqali kirish: tugma faqat serverda Google sozlangan bo‘lsa ko‘rinadi.
const googleErrors = {
  google_cancelled: "Google orqali kirish bekor qilindi.",
  google_state: "Kirish muddati tugadi. Qaytadan urinib ko‘ring.",
  google_failed: "Google orqali kirishda xatolik yuz berdi. Qaytadan urinib ko‘ring.",
  google_unknown: "Bu Google akkaunti tizimga bog‘lanmagan. Markaz administratoriga murojaat qiling.",
  google_off: "Google orqali kirish hali sozlanmagan.",
  google_busy: "Hozir ko‘rib chiqilmagan so‘rovlar juda ko‘p. Keyinroq urinib ko‘ring.",
  google_pending: "So‘rovingiz qabul qilindi. Administrator tasdiqlagach, shu Google akkaunti bilan kirishingiz mumkin."
};
const errorCode = new URLSearchParams(location.search).get("error");
if (googleErrors[errorCode]) {
  if (errorCode === "google_pending") {
    errorBox.textContent = googleErrors[errorCode];
    errorBox.className = "form-success";
  } else showError(googleErrors[errorCode]);
  history.replaceState(null, "", location.pathname);
}
fetch("/api/auth/providers", { credentials: "same-origin" })
  .then(r => r.ok ? r.json() : {})
  .then(p => { if (p.google) document.getElementById("googleBlock").classList.remove("hidden"); })
  .catch(() => {});
document.getElementById("googleBtn").addEventListener("click", () => {
  location.href = "/api/auth/google" + (rememberInput.checked ? "?remember=1" : "");
});

form.addEventListener("submit", async e => {
  if(submitBtn.disabled){e.preventDefault();return;}
  e.preventDefault();
  const username = usernameInput.value.trim().toLowerCase();
  const password = passwordInput.value;

  const empty = [];
  if (!username) empty.push(usernameInput);
  if (!password) empty.push(passwordInput);
  if (empty.length) {
    showError("Iltimos, login va parolni to‘liq kiriting.", empty);
    empty[0].focus();
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = "Tekshirilmoqda...";

  try {
    const response=await fetch('/api/login',{
      method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({username,password,remember:rememberInput.checked})
    }).catch(()=>{throw new Error('Server bilan aloqa yo‘q. npm start buyrug‘ini bajaring va http://localhost:3000 manzilini oching.');});
    let data;
    try { data=await response.json(); }
    catch { throw new Error('Bu manzilda tizim API serveri ishlamayapti. npm start buyrug‘ini bajaring va http://localhost:3000 manzilini oching.'); }
    if(!response.ok)throw new Error(data.error || 'Kirish bajarilmadi.');
    submitBtn.textContent='Muvaffaqiyatli ✓';
    location.replace('index.html');
  } catch(error) {
    submitBtn.disabled=false;submitBtn.textContent='Kirish';
    showError(location.protocol==='file:' ? 'npm start orqali serverni ishga tushiring va http://localhost:3000 manzilini oching.' : error.message);
    passwordInput.value='';passwordInput.focus();
  }
});
