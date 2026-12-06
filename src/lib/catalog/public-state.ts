import { normalizeAppearance } from "@/lib/appearance/theme";
import { DEFAULT_TEMPLATE, type AppState, type Service } from "./types";

export function publicCatalogState(state: AppState, tier: "retail" | "reseller"): AppState {
  const commercialId = tier === "reseller" ? "revendedores" : "clientes";
  return {
    version: state.version,
    catalogs: Object.fromEntries(Object.entries(state.catalogs).flatMap(([id, catalog]) => {
      if (!catalog) return [];
      const community = ["directory", "menu", "marketplace"].includes(catalog.spaceType);
      if (catalog.hidden || (!community && id !== commercialId) ||
          id === "cyberdoc" || (id === "clientes" && tier === "reseller") ||
          (id === "revendedores" && tier !== "reseller")) return [];
      const sectionTabs = catalog.sectionTabs?.filter(section => !section.hidden)
        .map(({ id, name }) => ({ id, name }));
      const hidden = new Set(catalog.sectionTabs?.filter(section => section.hidden).map(section => section.id));
      const categoryFields = (service: Service) => community ? {
        whatsapp: service.personalWhatsappEnabled ? service.whatsapp : undefined,
        personalWhatsappEnabled: service.personalWhatsappEnabled,
        linkedMenuUrl: service.linkedMenuUrl,
        serviceDays: service.serviceDays, businessHours: service.businessHours,
        address: service.address, mapsUrl: service.mapsUrl, homeDelivery: service.homeDelivery,
        paymentMethods: service.paymentMethods?.filter(method => ["cash", "transfer", "card"].includes(method)),
      } : {};
      return [[id, {
        id, name: catalog.name, subtitle: catalog.subtitle, spaceType: catalog.spaceType,
        appearance: normalizeAppearance(catalog.appearance), imageUrl: catalog.imageUrl,
        whatsappNumber: catalog.whatsappNumber, whatsappTemplate: DEFAULT_TEMPLATE,
        individualWhatsappEnabled: community && catalog.individualWhatsappEnabled,
        commercialFieldsEnabled: catalog.commercialFieldsEnabled, hidden: false,
        sectionTabs, sectionLabels: catalog.sectionLabels ? {
          perfiles: catalog.sectionLabels.perfiles, completas: catalog.sectionLabels.completas,
          tramites: catalog.sectionLabels.tramites, "ia-creatividad": catalog.sectionLabels["ia-creatividad"],
        } : undefined,
        categories: catalog.categories.map(category => ({
          id: category.id, name: category.name,
          subsections: category.subsections.map(({ id, name }) => ({ id, name })),
        })),
        services: catalog.services.filter(service => service.active && !hidden.has(service.sectionId ?? "")).map(service => ({
          id: service.id, name: service.name, price: service.price, priceText: service.priceText,
          categoryId: service.categoryId, subsectionId: service.subsectionId, sectionId: service.sectionId,
          description: service.description, devices: service.devices, profiles: service.profiles,
          delivery: service.delivery, warranty: service.warranty, active: true, favorite: service.favorite,
          icon: service.icon, plan: service.plan, users: service.users, vigencia: service.vigencia,
          requirements: service.requirements, sortIndex: service.sortIndex,
          pricingMonths: service.pricingMonths, onRequest: service.onRequest,
          ...categoryFields(service),
        })),
        log: [],
      }]];
    })),
  };
}
