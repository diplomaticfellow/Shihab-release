(() => {
  const toggle = document.querySelector("[data-lang-toggle]");
  if (!toggle) return;

  let language = "en";

  const setLanguage = (nextLanguage) => {
    language = nextLanguage;
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    document.body.dataset.language = language;

    document.querySelectorAll("[data-en][data-ar]").forEach((element) => {
      const value = element.dataset[language];
      if (typeof value === "string") element.textContent = value;
    });

    toggle.textContent = language === "en" ? "العربية" : "English";
    toggle.setAttribute("aria-label", language === "en" ? "Switch to Arabic" : "Switch to English");
    toggle.setAttribute("aria-pressed", language === "ar" ? "true" : "false");
  };

  toggle.addEventListener("click", () => {
    setLanguage(language === "en" ? "ar" : "en");
  });
})();