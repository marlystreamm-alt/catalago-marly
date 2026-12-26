export const COMMERCIAL_PILOT_SLUG = "martgor-piloto-comercial";

export function isCommercialPilot(slug: string) {
  return slug === COMMERCIAL_PILOT_SLUG;
}

// Reopening commercial trials requires an explicit release.
export const commercialPilotsPaused = true;
