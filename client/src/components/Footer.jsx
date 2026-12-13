import React from "react";
import { Link } from "react-router-dom";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";
import { label } from "../store/atelier.js";
import { useSettings } from "../store/settings.jsx";

export default function Footer() {
  const { settings: s } = useSettings();
  const { language } = useStorefrontLanguage();
  const name = s?.storeName || "";
  const note = (language==="it" && s?.contactNoteIt) || s?.contactNote || "";
  const year = new Date().getFullYear();
  return (
    <footer className="footer bc-store-footer">
      <div className="container footer-top">
        <div>
          © {year}{" "}
          {name ? (
            name
          ) : (
            <span className="inline-block h-3 w-16 bg-slate-800 rounded align-middle" aria-hidden />
          )}
        </div>
        {note && <div className="bc-footer-note">{note}</div>}
        {s?.atelier?.footerLink && <a href={s.atelier.footerLink} target="_blank" rel="noopener noreferrer">
          {label(s.atelier, language, "footer", s.atelier.footerLink)}
        </a>}
        <div className="bc-footer-project">
          <span>Powered by Bancarella · Open source</span>
          <a
            href="https://github.com/isolabellart/Bancarella"
            target="_blank"
            rel="noreferrer"
            className="bc-footer-github"
            aria-label="Bancarella on GitHub"
          >
            <svg
              viewBox="0 0 16 16"
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4 fill-current"
              aria-hidden="true"
            >
              <path d="M8 0C3.58 0 0 3.58 0 8a8 8 0 0 0 5.47 7.59c.4.07.55-.17.55-.38l-.01-1.35c-2.01.44-2.53-.97-2.53-.97-.36-.92-.88-1.16-.88-1.16-.72-.49.05-.48.05-.48.8.06 1.22.83 1.22.83.71 1.21 1.87.86 2.33.66.07-.52.28-.86.5-1.06-1.6-.18-3.28-.8-3.28-3.55 0-.78.28-1.41.74-1.9-.07-.18-.32-.9.07-1.88 0 0 .6-.19 1.98.73a6.9 6.9 0 0 1 1.8-.24c.61 0 1.22.08 1.8.24 1.38-.92 1.98-.73 1.98-.73.39.98.14 1.7.07 1.88.46.49.74 1.12.74 1.9 0 2.76-1.69 3.37-3.3 3.55.29.24.54.73.54 1.48l-.01 2.19c0 .21.15.45.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
            </svg>
            <span className="font-medium">Bancarella</span>
          </a>
          <span aria-hidden="true">·</span>
          <Link
            to="/admin"
            className="bc-footer-admin-inline"
            aria-label={language === "it" ? "Accesso Admin" : "Admin access"}
          >
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <rect x="5" y="10" width="14" height="11" rx="2"/>
              <path d="M8 10V7a4 4 0 0 1 8 0v3"/>
            </svg>
            <span>Admin</span>
          </Link>
        </div>
      </div>

    </footer>
  );
}
