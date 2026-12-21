import React from "react";
import { getTextDirection, type AppLanguage } from "../utils/preferences";

interface LanguageSwitcherProps {
  language: AppLanguage;
  onChange: (language: AppLanguage) => void;
}

export function LanguageSwitcher({ language, onChange }: LanguageSwitcherProps) {
  return (
    <div className="language-switcher" role="group" aria-label="Interface language">
      <button type="button" className={language === "en" ? "active" : ""} aria-pressed={language === "en"} aria-label="Use English" onClick={() => onChange("en")}>EN</button>
      <button type="button" className={language === "ar" ? "active" : ""} aria-pressed={language === "ar"} aria-label="استخدم العربية" dir={getTextDirection("ar")} onClick={() => onChange("ar")}>العربية</button>
    </div>
  );
}
