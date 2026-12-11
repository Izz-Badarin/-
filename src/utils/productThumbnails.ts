// Real official Deye/Jinko & studio product image paths + smart catalog image resolver
// Note: Uses root-relative URL strings (copied to dist/src/assets by Vite plugin) so shared server.ts modules never import binary files.

export const PRODUCT_CATEGORY_IMAGE_URLS = {
  // Real official Jinko Solar panels
  jinko635Panel: '/src/assets/images/real_jinko_panel_635.jpg',
  jinkoTigerPanel: '/src/assets/images/real_jinko_panel_tiger.png',
  panels: '/src/assets/images/prod_solar_panel_1796152576490.jpg',

  // Real official Deye Hybrid Inverters (LV 1P / LV 3P / HV 3P)
  deyeInvLvOg: '/src/assets/images/real_deye_inv_lv_og.webp',
  deyeInvLv1P: '/src/assets/images/real_deye_inv_lv_12_16k.png',
  deyeInvLv3P: '/src/assets/images/real_deye_inv_lv_3p.png',
  deyeInvHv25: '/src/assets/images/real_deye_inv_hv_25k_sq.jpg',
  deyeInvHv50: '/src/assets/images/real_deye_inv_hv_50k.png',
  inverters: '/src/assets/images/prod_hybrid_inverter_1796152577700.jpg',

  // Real official Deye Batteries (HV Stack/BMS + LV Wall/Rack)
  deyeBatHv: '/src/assets/images/real_deye_bat_hv.jpg',
  deyeBatLvWall: '/src/assets/images/real_deye_bat_lv_sef5.jpg',
  deyeBatLvRack: '/src/assets/images/real_deye_bat_lv_rack.jpg',
  batteries: '/src/assets/images/prod_lithium_battery_1796152578024.jpg',

  // Protection, cables, mounting, tools & systems
  breakers: '/src/assets/images/prod_breakers_protection_1796152578579.jpg',
  cables: '/src/assets/images/prod_cables_conduits_1796152579931.jpg',
  mounting: '/src/assets/images/prod_mounting_tools_1796152580042.jpg',
  accessories: '/src/assets/images/prod_mounting_tools_1796152580042.jpg',
  wind: '/src/assets/images/rawafid_wind_commercial_1795963600837.jpg',
  storageSystem: '/src/assets/images/rawafid_hybrid_storage_1795963600759.jpg',
} as const;

export function isLegacySeedProductImage(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return true;
  const trimmed = url.trim().toLowerCase();
  if (!trimmed) return true;
  if (trimmed.startsWith('data:image/svg+xml')) return true;
  if (
    trimmed.startsWith('https://thumb.wikimedia.org/') ||
    trimmed.startsWith('https://deye.com/') ||
    trimmed.startsWith('https://jinkosolarcdn.shwebspace.com/')
  ) {
    return true;
  }
  return false;
}

export function shouldUpgradeCatalogImage(currentUrl?: string | null, targetSeedUrl?: string | null): boolean {
  if (isLegacySeedProductImage(currentUrl)) return true;
  const current = (currentUrl || '').trim();
  const target = (targetSeedUrl || '').trim();
  if (current.startsWith('/src/assets/images/') && target && current !== target) {
    return true;
  }
  return false;
}

export function getSmartProductCatalogImage(
  category: string,
  hintText?: string
): string {
  const hint = (hintText || '').toLowerCase();

  if (category === 'panels') {
    if (/635/.test(hint) && /jinko|جينكو|jk635/.test(hint)) {
      return PRODUCT_CATEGORY_IMAGE_URLS.jinko635Panel;
    }
    if (/jinko|جينكو|jk620|jk/.test(hint)) {
      return PRODUCT_CATEGORY_IMAGE_URLS.jinkoTigerPanel;
    }
    if (/ja\s*solar|595/.test(hint)) {
      return PRODUCT_CATEGORY_IMAGE_URLS.panels;
    }
    return PRODUCT_CATEGORY_IMAGE_URLS.jinkoTigerPanel;
  }

  if (category === 'inverters') {
    if (/off-?grid|general|1\.2|2\.4|1-2k|2-4k/.test(hint)) {
      return PRODUCT_CATEGORY_IMAGE_URLS.inverters;
    }
    // High-Voltage Deye 3-Phase Industrial (50kW, 80kW, 125kW)
    if (/(50k|80k|125k)/.test(hint) || (/hv|high voltage|hp3/.test(hint) && /50|80|125/.test(hint))) {
      return PRODUCT_CATEGORY_IMAGE_URLS.deyeInvHv50;
    }
    // High-Voltage Deye 3-Phase Commercial (25kW, 30kW)
    if (/\bhv\b|high voltage|hp3|25k|30k/.test(hint)) {
      return PRODUCT_CATEGORY_IMAGE_URLS.deyeInvHv25;
    }
    // Compact Single-Phase Deye (5kW OG01 / 6.6kW)
    if (/og01|5kw|5k\b|6\.6/.test(hint)) {
      return PRODUCT_CATEGORY_IMAGE_URLS.deyeInvLvOg;
    }
    // Three-Phase Low Voltage Deye (12kW 3P, 15kW 3P, 20kW 3P, lp3)
    if (/3p|3\s*فاز|3-phase|lp3|sm-inv-dy-12k|sm-inv-dy-20k|15k|20k/.test(hint)) {
      return PRODUCT_CATEGORY_IMAGE_URLS.deyeInvLv3P;
    }
    // Single-Phase Low Voltage Deye (8kW, 10kW, 12kW 1P, 16kW 1P)
    return PRODUCT_CATEGORY_IMAGE_URLS.deyeInvLv1P;
  }

  if (category === 'wind') return PRODUCT_CATEGORY_IMAGE_URLS.wind;

  if (category === 'batteries') {
    // LVTOPSUN & Xpers cabinets
    if (/lvtopsun|lvts/.test(hint)) {
      return PRODUCT_CATEGORY_IMAGE_URLS.storageSystem;
    }
    if (/xpers/.test(hint)) {
      return PRODUCT_CATEGORY_IMAGE_URLS.batteries;
    }
    // Deye High Voltage (BOS-G Pro, HV 5kWh, BMS HV)
    if (/\bhv\b|high voltage|جهد عالي|bos-g|bosgp|\bbms\b/.test(hint)) {
      return PRODUCT_CATEGORY_IMAGE_URLS.deyeBatHv;
    }
    // Deye Low Voltage Rack/Pack (SE-F5 Pack, 16kWh Rack)
    if (/pack|16k|16kwh|rack|se-g5/.test(hint)) {
      return PRODUCT_CATEGORY_IMAGE_URLS.deyeBatLvRack;
    }
    // Deye Low Voltage Wall-Mount (SE-F5 PLUS, LV 5kWh)
    return PRODUCT_CATEGORY_IMAGE_URLS.deyeBatLvWall;
  }

  if (category === 'breakers') return PRODUCT_CATEGORY_IMAGE_URLS.breakers;
  if (category === 'cables') return PRODUCT_CATEGORY_IMAGE_URLS.cables;
  if (category === 'mounting') return PRODUCT_CATEGORY_IMAGE_URLS.mounting;

  // Smart sub-routing for tools, connectors, lugs & accessories
  if (
    /mc4|lug|نعل|كابل|سلك|wire|sleeve|سليييف|klm|كلمن|terminal|noz|glan|رأس بربيش|مجرى/.test(
      hint
    )
  ) {
    return PRODUCT_CATEGORY_IMAGE_URLS.cables;
  }
  if (/pwbk|power bank|بور بانك/.test(hint)) {
    return PRODUCT_CATEGORY_IMAGE_URLS.batteries;
  }
  if (/box|علبة|صندوق|breaker|قاطع|spd|ats|صواعق|timer|ساعة وقت/.test(hint)) {
    return PRODUCT_CATEGORY_IMAGE_URLS.breakers;
  }

  return PRODUCT_CATEGORY_IMAGE_URLS.mounting;
}

export function getCategoryFallbackImage(category: string, label?: string): string {
  return getSmartProductCatalogImage(category, label);
}
