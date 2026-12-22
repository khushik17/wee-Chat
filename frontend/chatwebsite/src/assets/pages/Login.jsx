import React from "react";
import { SignIn } from "@clerk/clerk-react";
import AuthShell from "../components/AuthShell";
import { clerkAppearance } from "../../config/clerkAppearance";

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back 👋"
      subtitle="Your memes and conversations are right where you left them."
    >
      <SignIn
        path="/sign-in"
        routing="path"
        signUpUrl="/sign-up"
        forceRedirectUrl="/profile"
        appearance={clerkAppearance}
      />
    </AuthShell>
  );
}
