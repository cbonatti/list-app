import { AuthConfig } from "convex/server";

const configured = process.env.CLERK_JWT_ISSUER_DOMAIN?.replace(/\/$/, "");

function clerkIssuerVariants(domain: string | undefined) {
  if (!domain) return [];
  const variants = new Set([domain]);
  if (domain.includes(".clerk.accounts.dev")) {
    variants.add(domain.replace(".clerk.accounts.dev", ".accounts.dev"));
  } else if (domain.endsWith(".accounts.dev")) {
    variants.add(domain.replace(/\.accounts\.dev$/, ".clerk.accounts.dev"));
  }
  return [...variants];
}

export default {
  providers: clerkIssuerVariants(configured).map((domain) => ({
    domain,
    applicationID: "convex",
  })),
} satisfies AuthConfig;
