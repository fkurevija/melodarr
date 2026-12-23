"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast-provider";
import { withBasePath } from "@/lib/navigation/base-path";

type SetupState = {
  username: string;
  password: string;
  confirmPassword: string;
  setupToken: string;
};

const initialState: SetupState = {
  username: "",
  password: "",
  confirmPassword: "",
  setupToken: ""
};

export function SetupWizardForm() {
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = useState<SetupState>(initialState);
  const [saving, setSaving] = useState(false);
  const [passwordMismatch, setPasswordMismatch] = useState(false);

  const usernameMaxLength = 100;
  const usernameRemaining = usernameMaxLength - state.username.length;

  const clearPasswordMismatch = () => void setPasswordMismatch(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (state.password !== state.confirmPassword) {
      setPasswordMismatch(true);
      toast.error("Passwords do not match.", "Setup");
      return;
    }

    setPasswordMismatch(false);

    setSaving(true);

    const response = await fetch(withBasePath("/api/setup"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        username: state.username.trim(),
        password: state.password,
        setupToken: state.setupToken.trim()
      })
    });

    const payload = (await response.json()) as { error?: string };

    if (!response.ok) {
      toast.error(payload.error ?? "Setup failed", "Setup");
      setSaving(false);
      return;
    }

    router.replace(withBasePath("/admin/settings"));
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div className="text-center space-y-3">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-accent/20 bg-accent/10">
          <svg className="h-8 w-8 text-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 9l10.5-3m0 6.553v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 11-.99-3.498l1.33-.377a2.25 2.25 0 001.632-2.163zm0 0V2.25L9 5.25v10.303m0 0v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 01-.99-3.498l1.33-.377a2.25 2.25 0 001.632-2.163z" />
          </svg>
        </div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-accent">
          Welcome to Melodarr
        </h1>
        <p className="text-muted max-w-sm mx-auto">
          Create your administrator account to get started. You can configure integrations after setup.
        </p>
      </div>

      <form className="panel space-y-8 p-6 sm:p-8" onSubmit={onSubmit}>
        <section className="space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent text-sm font-semibold">
              1
            </div>
            <h2 className="section-heading">Administrator Account</h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm" htmlFor="setup-username">
                <span className="mb-2 block text-muted">Username</span>
                <input
                  id="setup-username"
                  required
                  autoComplete="username"
                  maxLength={100}
                  value={state.username}
                  onChange={(event) => setState((prev) => ({ ...prev, username: event.target.value }))}
                  className="field"
                  placeholder="Choose a username"
                />
              </label>
              <p className={`text-xs ${usernameRemaining === 0 ? "text-danger" : "text-muted"}`}>
                {usernameRemaining} characters remaining
              </p>
            </div>
            <div className="hidden sm:block" aria-hidden="true" />

            <label className="block text-sm" htmlFor="setup-password">
              <span className="mb-2 block text-muted">Password</span>
              <input
                id="setup-password"
                required
                autoComplete="new-password"
                type="password"
                minLength={8}
                maxLength={128}
                value={state.password}
                onChange={(event) => {
                  clearPasswordMismatch();
                  setState((prev) => ({ ...prev, password: event.target.value }))}
                }
                className="field"
                placeholder="Create a password"
              />
            </label>

            <label className="block text-sm" htmlFor="setup-confirm-password">
              <span className="mb-2 block text-muted">Confirm Password</span>
              <input
                id="setup-confirm-password"
                required
                autoComplete="new-password"
                type="password"
                minLength={8}
                maxLength={128}
                value={state.confirmPassword}
                onChange={(event) => {
                  const value = event.target.value;
                  setPasswordMismatch(Boolean(state.password && value !== state.password));
                  setState((prev) => ({ ...prev, confirmPassword: value }));
                }}
                className={`field ${passwordMismatch ? "field-error" : ""}`}
                aria-invalid={passwordMismatch}
                aria-describedby={passwordMismatch ? "setup-confirm-password-error" : undefined}
                placeholder="Confirm your password"
              />
              {passwordMismatch && (
                <p id="setup-confirm-password-error" className="text-xs text-danger" role="alert">
                  Passwords do not match.
                </p>
              )}
            </label>
          </div>
        <label className="block text-sm" htmlFor="setup-token">
          <span className="mb-2 block text-muted">Setup token</span>
          <input
            id="setup-token"
            autoComplete="off"
            type="password"
            minLength={16}
            maxLength={256}
            value={state.setupToken}
            onChange={(event) =>
              setState((prev) => ({ ...prev, setupToken: event.target.value }))
            }
            className="field"
            placeholder="If setup is protected"
          />
        </label>
        </section>

        <div className="rounded-xl border border-accent/10 bg-accent/5 p-4 space-y-2">
          <p className="text-sm font-medium text-accent/90">What happens next</p>
          <ul className="text-sm text-muted space-y-1.5">
            <li className="flex items-start gap-2">
              <svg className="h-4 w-4 mt-0.5 text-accent/80 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              </svg>
              <span>Create your admin account</span>
            </li>
            <li className="flex items-start gap-2">
              <svg className="h-4 w-4 mt-0.5 text-accent/80 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              </svg>
              <span>Configure Jellyfin and Lidarr in Settings</span>
            </li>
            <li className="flex items-start gap-2">
              <svg className="h-4 w-4 mt-0.5 text-accent/80 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              </svg>
              <span>Start discovering and requesting music</span>
            </li>
          </ul>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="btn-primary w-full py-3.5"
        >
          {saving ? (
            <span className="flex items-center justify-center gap-2">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              Creating account...
            </span>
          ) : (
            "Create Administrator"
          )}
        </button>
      </form>

      <p className="text-center text-sm text-muted">
        You can connect Jellyfin and Lidarr from Settings after setup.
      </p>
    </div>
  );
}
