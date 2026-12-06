"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

// Password field with an eye button to reveal what you typed. Takes the same
// props as <input>; `wrapperStyle` styles the outer box (e.g. flex sizing).
export default function PasswordInput({
  wrapperStyle,
  style,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & {
  wrapperStyle?: React.CSSProperties;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div style={{ position: "relative", width: "100%", ...wrapperStyle }}>
      <input
        {...props}
        type={shown ? "text" : "password"}
        style={{ ...style, width: "100%", paddingRight: "40px", boxSizing: "border-box" }}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        title={shown ? "Hide password" : "Show password"}
        tabIndex={-1}
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          right: "8px",
          display: "flex",
          alignItems: "center",
          background: "transparent",
          border: "none",
          padding: "0 4px",
          color: "var(--color-text-muted)",
          cursor: "pointer",
        }}
      >
        {shown ? <EyeOff size={18} strokeWidth={1.75} aria-hidden /> : <Eye size={18} strokeWidth={1.75} aria-hidden />}
      </button>
    </div>
  );
}
