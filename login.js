// Demo foydalanuvchilar. Eslatma: bu faqat front-end namunasi —
// haqiqiy tizimda login/parol tekshiruvi serverda bajarilishi kerak.
const users = {
  admin:   { password:"admin123",   role:"admin",   name:"Aziza Karimova",   initials:"AK" },
  ustoz:   { password:"ustoz123",   role:"teacher", name:"Sardor Qodirov",   initials:"SQ" },
  oquvchi: { password:"oquvchi123", role:"student", name:"Malika Karimova",  initials:"MK" },
  otaona:  { password:"otaona123",  role:"parent",  name:"Dilnoza Karimova", initials:"DK" }
};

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
  errorBox.classList.remove("hidden");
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

document.querySelectorAll(".demo-chip").forEach(chip => {
  chip.addEventListener("click", () => {
    const login = chip.dataset.user;
    usernameInput.value = login;
    passwordInput.value = users[login].password;
    clearError();
    submitBtn.focus();
  });
});

form.addEventListener("submit", e => {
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

  setTimeout(() => {
    const user = users[username];
    if (!user || user.password !== password) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Kirish";
      showError("Login yoki parol noto‘g‘ri. Qaytadan urinib ko‘ring.", [usernameInput, passwordInput]);
      passwordInput.value = "";
      passwordInput.focus();
      return;
    }

    const session = {
      username,
      role: user.role,
      name: user.name,
      initials: user.initials,
      loginAt: new Date().toISOString()
    };
    try {
      const storage = rememberInput.checked ? localStorage : sessionStorage;
      localStorage.removeItem("repetitorSession");
      sessionStorage.removeItem("repetitorSession");
      storage.setItem("repetitorSession", JSON.stringify(session));
      localStorage.setItem("repetitorRole", user.role);
    } catch (err) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Kirish";
      showError("Brauzer xotirasiga yozib bo‘lmadi. Shaxsiy (incognito) rejimni o‘chirib ko‘ring.");
      return;
    }
    submitBtn.textContent = "Muvaffaqiyatli ✓";
    location.replace("index.html");
  }, 500);
});
