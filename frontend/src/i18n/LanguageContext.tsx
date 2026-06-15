import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { storage } from "@/src/utils/storage";
import { DEFAULT_LANGUAGE, findLanguage, LanguageOption } from "./languages";

const LANG_KEY = "mediclear_lang";

type LangCtx = {
  language: LanguageOption;
  setLanguage: (lang: LanguageOption) => Promise<void>;
  ready: boolean;
};

const LanguageContext = createContext<LangCtx | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLangState] = useState<LanguageOption>(DEFAULT_LANGUAGE);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      const saved = await storage.getItem<string>(LANG_KEY, "");
      if (saved) setLangState(findLanguage(saved));
      setReady(true);
    })();
  }, []);

  const setLanguage = useCallback(async (lang: LanguageOption) => {
    setLangState(lang);
    await storage.setItem(LANG_KEY, lang.code);
  }, []);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, ready }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used inside LanguageProvider");
  return ctx;
}

// Minimal UI labels translation (kept small; medical content is AI-translated)
const UI_STRINGS: Record<string, Record<string, string>> = {
  // English (default - shown if a language not listed)
  en: {
    home: "Home", reports: "Reports", reminders: "Reminders", profile: "Profile",
    upload: "Upload", summary: "Summary", medicines: "Medicines", lab_values: "Lab Values",
    language: "Language", change_language: "Change Language", normal: "Normal", high: "High", low: "Low",
    no_medicines: "No medicines found", no_lab: "No lab values found",
    timing: "Timing", dosage: "Dosage", duration: "Duration", purpose: "Purpose",
    normal_range: "Normal range", recommendations: "Recommendations", warnings: "Warnings",
    translating: "Translating to your language...", search_language: "Search language",
  },
  hi: {
    home: "होम", reports: "रिपोर्ट्स", reminders: "रिमाइंडर", profile: "प्रोफाइल",
    upload: "अपलोड", summary: "सारांश", medicines: "दवाइयाँ", lab_values: "लैब वैल्यूज़",
    language: "भाषा", change_language: "भाषा बदलें", normal: "सामान्य", high: "ज़्यादा", low: "कम",
    no_medicines: "कोई दवाई नहीं मिली", no_lab: "कोई लैब वैल्यू नहीं मिली",
    timing: "समय", dosage: "खुराक", duration: "अवधि", purpose: "उद्देश्य",
    normal_range: "सामान्य रेंज", recommendations: "सुझाव", warnings: "चेतावनी",
    translating: "आपकी भाषा में अनुवाद हो रहा है...", search_language: "भाषा खोजें",
  },
};

export function useT() {
  const { language } = useLanguage();
  return useCallback(
    (key: keyof typeof UI_STRINGS["en"]) => {
      const dict = UI_STRINGS[language.code] || UI_STRINGS[language.code.split("-")[0]] || UI_STRINGS.en;
      return dict[key] || UI_STRINGS.en[key] || key;
    },
    [language]
  );
}
