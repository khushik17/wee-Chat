import React from "react";
import { SignUp } from "@clerk/clerk-react";
import AuthShell from "../components/AuthShell";
import { clerkAppearance } from "../../config/clerkAppearance";

export default function SignUpPage() {
  return (
    <AuthShell
      title="Join the fun ✨"
      subtitle="Create your account in seconds and start sharing memes with friends."
    >
      <SignUp
        path="/sign-up"
        routing="path"
        signInUrl="/sign-in"
        forceRedirectUrl="/profile"
        appearance={clerkAppearance}
      />
    </AuthShell>
  );
}
