import type { AppLanguage } from '../services/pairingStore';

export interface MobileTranslation {
  appName: string;
  readOnlyBadge: string;
  tabs: {
    dashboard: string;
    invoices: string;
    customers: string;
    buyers: string;
    products: string;
    expenses: string;
    sync: string;
  };
  common: {
    search: string;
    noData: string;
    syncFirstHint: string;
    bills: string;
    billed: string;
    jama: string;
    baki: string;
    paid: string;
    due: string;
    customer: string;
    buyer: string;
    back: string;
    all: string;
    today: string;
    thisWeek: string;
    thisMonth: string;
    thisYear: string;
    light: string;
    dark: string;
    system: string;
  };
  dashboard: {
    title: string;
    totalBilled: string;
    totalJama: string;
    pendingBaki: string;
    totalExpenses: string;
    invoicesCount: string;
    paidBills: string;
    pendingBills: string;
    customersAndBuyers: string;
    recentInvoices: string;
    recentPayments: string;
    lastSync: string;
    neverSynced: string;
  };
  invoices: {
    title: string;
    searchPlaceholder: string;
    allParties: string;
    customersOnly: string;
    buyersOnly: string;
    allStatus: string;
    paidOnly: string;
    bakiOnly: string;
    itemsTitle: string;
    paymentHistory: string;
    noPayments: string;
    notes: string;
    qty: string;
    rate: string;
    amount: string;
  };
  parties: {
    customersTitle: string;
    buyersTitle: string;
    searchCustomers: string;
    searchBuyers: string;
    ledgerTitle: string;
    totalBilled: string;
    totalJama: string;
    totalBaki: string;
    billsList: string;
    paymentsList: string;
    noBills: string;
    noPayments: string;
  };
  products: {
    title: string;
    searchPlaceholder: string;
    rate: string;
    unit: string;
  };
  expenses: {
    title: string;
    totalLabel: string;
    empty: string;
  };
  sync: {
    title: string;
    subtitle: string;
    pairedStatus: string;
    unpairedStatus: string;
    laptopAddress: string;
    devicePrefix: string;
    shopName: string;
    lastSyncedAt: string;
    never: string;
    syncNow: string;
    syncing: string;
    testPing: string;
    checking: string;
    pingSuccess: string;
    syncSuccess: string;
    scanQrBtn: string;
    closeScannerBtn: string;
    cameraPermissionTitle: string;
    cameraPermissionMsg: string;
    grantCameraBtn: string;
    pasteFallbackLabel: string;
    pasteFallbackPlaceholder: string;
    pairFromTextBtn: string;
    unpairBtn: string;
    unpairConfirmTitle: string;
    unpairConfirmMsg: string;
    cancel: string;
    appearanceTitle: string;
    languageLabel: string;
    themeLabel: string;
    errors: {
      UNREACHABLE: string;
      SYNC_OFF: string;
      TOKEN_REVOKED: string;
      INVALID_RESPONSE: string;
      SERVER_ERROR: string;
    };
  };
}

export const mobileTranslations: Record<AppLanguage, MobileTranslation> = {
  en: {
    appName: 'Shayona Enterprise',
    readOnlyBadge: 'Read-Only Companion',
    tabs: {
      dashboard: 'Dashboard',
      invoices: 'Invoices',
      customers: 'Customers',
      buyers: 'Buyers',
      products: 'Products',
      expenses: 'Expenses',
      sync: 'Sync',
    },
    common: {
      search: 'Search...',
      noData: 'No records synced yet.',
      syncFirstHint: 'Pair with your laptop and tap "Sync now" in the Sync tab.',
      bills: 'Bills',
      billed: 'Billed',
      jama: 'Jama (Paid)',
      baki: 'Baki (Due)',
      paid: 'PAID',
      due: 'BAKI',
      customer: 'Customer',
      buyer: 'Buyer',
      back: 'Back',
      all: 'All',
      today: 'Today',
      thisWeek: 'This Week',
      thisMonth: 'This Month',
      thisYear: 'This Year',
      light: 'Light',
      dark: 'Dark',
      system: 'Auto',
    },
    dashboard: {
      title: 'Business Overview',
      totalBilled: 'Total Billed',
      totalJama: 'Total Jama',
      pendingBaki: 'Pending Baki',
      totalExpenses: 'Total Expenses',
      invoicesCount: 'Invoices',
      paidBills: 'Paid Bills',
      pendingBills: 'Pending Bills',
      customersAndBuyers: 'Customers & Buyers',
      recentInvoices: 'Recent Invoices',
      recentPayments: 'Recent Payments',
      lastSync: 'Last Synced',
      neverSynced: 'Not synced yet',
    },
    invoices: {
      title: 'Invoices',
      searchPlaceholder: 'Search invoice #, party name, mobile...',
      allParties: 'All Parties',
      customersOnly: 'Customers',
      buyersOnly: 'Buyers',
      allStatus: 'All',
      paidOnly: 'Paid',
      bakiOnly: 'Pending Baki',
      itemsTitle: 'Line Items',
      paymentHistory: 'Payment History',
      noPayments: 'No payments recorded for this invoice.',
      notes: 'Notes',
      qty: 'Qty',
      rate: 'Rate',
      amount: 'Amount',
    },
    parties: {
      customersTitle: 'Customers',
      buyersTitle: 'Buyers',
      searchCustomers: 'Search customer by name or mobile...',
      searchBuyers: 'Search buyer by name or mobile...',
      ledgerTitle: 'Ledger Summary',
      totalBilled: 'Total Billed',
      totalJama: 'Total Jama',
      totalBaki: 'Outstanding Baki',
      billsList: 'Bills',
      paymentsList: 'Payments',
      noBills: 'No bills found for this party.',
      noPayments: 'No payments found for this party.',
    },
    products: {
      title: 'Products',
      searchPlaceholder: 'Search products...',
      rate: 'Rate',
      unit: 'Unit',
    },
    expenses: {
      title: 'Expenses',
      totalLabel: 'Filtered Expenses',
      empty: 'No expenses in this date range.',
    },
    sync: {
      title: 'Laptop Wi-Fi Sync',
      subtitle: 'Pair with Shayona Desktop over office Wi-Fi to browse offline.',
      pairedStatus: 'Paired & Ready',
      unpairedStatus: 'Not Paired',
      laptopAddress: 'Laptop Address',
      devicePrefix: 'Phone Prefix',
      shopName: 'Shop',
      lastSyncedAt: 'Last Sync',
      never: 'Never',
      syncNow: 'Sync Now',
      syncing: 'Syncing...',
      testPing: 'Check Laptop Connection',
      checking: 'Checking...',
      pingSuccess: 'Laptop is reachable and bearer token is valid.',
      syncSuccess: 'Snapshot downloaded and saved offline in SQLite.',
      scanQrBtn: 'Scan Pairing QR Code',
      closeScannerBtn: 'Cancel Camera Scan',
      cameraPermissionTitle: 'Camera permission needed',
      cameraPermissionMsg: 'Allow camera access to scan the QR code shown in Desktop Settings -> Mobile devices.',
      grantCameraBtn: 'Allow Camera',
      pasteFallbackLabel: 'Or paste QR JSON / Enter pairing JSON manually:',
      pasteFallbackPlaceholder: '{"ip":"192.168.1.5","port":8787,"token":"...","prefix":"M1","shopName":"..."}',
      pairFromTextBtn: 'Pair Using JSON',
      unpairBtn: 'Unpair Device',
      unpairConfirmTitle: 'Unpair this phone?',
      unpairConfirmMsg: 'This removes the stored token and clears the local offline snapshot on this phone.',
      cancel: 'Cancel',
      appearanceTitle: 'Language & Appearance',
      languageLabel: 'Language',
      themeLabel: 'Theme',
      errors: {
        UNREACHABLE: 'Laptop is unreachable. Check that Shayona Desktop is open, both devices are on the same office Wi-Fi, and Windows Firewall allows port 8787.',
        SYNC_OFF: 'Mobile sync is turned OFF on the desktop app. Enable it in Desktop Settings -> Mobile devices.',
        TOKEN_REVOKED: 'This phone token was revoked or replaced on the desktop. Unpair and scan a new QR code.',
        INVALID_RESPONSE: 'Desktop returned an unexpected response format.',
        SERVER_ERROR: 'Desktop reported an error while syncing.',
      },
    },
  },
  gu: {
    appName: 'શાયોના એન્ટરપ્રાઇઝ',
    readOnlyBadge: 'રીડ-ઓન્લી મોબાઇલ વ્યૂ',
    tabs: {
      dashboard: 'ડેશબોર્ડ',
      invoices: 'બધા બિલ',
      customers: 'ગ્રાહકો',
      buyers: 'ખરીદનાર',
      products: 'પ્રોડક્ટ્સ',
      expenses: 'ખર્ચા',
      sync: 'સિંક',
    },
    common: {
      search: 'શોધો...',
      noData: 'હજી સુધી કોઈ ડેટા સિંક થયો નથી.',
      syncFirstHint: 'સિંક ટેબમાં લેપટોપ સાથે પેર કરો અને "હમણાં સિંક કરો" દબાવો.',
      bills: 'બિલ',
      billed: 'કુલ બિલ',
      jama: 'જમા',
      baki: 'બાકી',
      paid: 'ચૂકવેલ',
      due: 'બાકી',
      customer: 'ગ્રાહક',
      buyer: 'ખરીદનાર',
      back: 'પાછા',
      all: 'બધા',
      today: 'આજનું',
      thisWeek: 'આ અઠવાડિયું',
      thisMonth: 'આ મહિનો',
      thisYear: 'આ વર્ષ',
      light: 'લાઇટ',
      dark: 'ડાર્ક',
      system: 'ઓટો',
    },
    dashboard: {
      title: 'વ્યવસાય સારાંશ',
      totalBilled: 'કુલ બિલિંગ',
      totalJama: 'કુલ જમા',
      pendingBaki: 'બાકી રકમ',
      totalExpenses: 'કુલ ખર્ચ',
      invoicesCount: 'બિલ સંખ્યા',
      paidBills: 'ચૂકવેલ બિલ',
      pendingBills: 'બાકી બિલ',
      customersAndBuyers: 'ગ્રાહકો અને ખરીદનાર',
      recentInvoices: 'તાજેતરના બિલ',
      recentPayments: 'તાજેતરની ચુકવણી',
      lastSync: 'છેલ્લું સિંક',
      neverSynced: 'હજી સિંક થયું નથી',
    },
    invoices: {
      title: 'બિલ ઇતિહાસ',
      searchPlaceholder: 'બિલ નં., નામ અથવા મોબાઇલથી શોધો...',
      allParties: 'બધા',
      customersOnly: 'ગ્રાહકો',
      buyersOnly: 'ખરીદનાર',
      allStatus: 'બધી સ્થિતિ',
      paidOnly: 'ચૂકવેલ',
      bakiOnly: 'બાકી',
      itemsTitle: 'બિલની વસ્તુઓ',
      paymentHistory: 'ચુકવણી ઇતિહાસ',
      noPayments: 'આ બિલ સામે કોઈ ચુકવણી નોંધાઈ નથી.',
      notes: 'નોંધ',
      qty: 'જથ્થો',
      rate: 'ભાવ',
      amount: 'રકમ',
    },
    parties: {
      customersTitle: 'ગ્રાહકો',
      buyersTitle: 'ખરીદનાર (Buyers)',
      searchCustomers: 'નામ અથવા મોબાઇલથી ગ્રાહક શોધો...',
      searchBuyers: 'નામ અથવા મોબાઇલથી ખરીદનાર શોધો...',
      ledgerTitle: 'ખાતા સારાંશ',
      totalBilled: 'કુલ બિલિંગ',
      totalJama: 'કુલ જમા',
      totalBaki: 'બાકી રકમ',
      billsList: 'બિલ યાદી',
      paymentsList: 'ચુકવણી યાદી',
      noBills: 'આ પાર્ટી માટે કોઈ બિલ નથી.',
      noPayments: 'આ પાર્ટી માટે કોઈ ચુકવણી નથી.',
    },
    products: {
      title: 'પ્રોડક્ટ્સ',
      searchPlaceholder: 'પ્રોડક્ટ શોધો...',
      rate: 'ભાવ',
      unit: 'એકમ',
    },
    expenses: {
      title: 'ખર્ચા (Expenses)',
      totalLabel: 'કુલ ખર્ચ',
      empty: 'આ તારીખમાં કોઈ ખર્ચ મળ્યો નથી.',
    },
    sync: {
      title: 'લેપટોપ Wi-Fi સિંક',
      subtitle: 'ઓફલાઇન જોવા માટે ઓફિસ Wi-Fi પર Shayona Desktop સાથે જોડો.',
      pairedStatus: 'જોડાયેલ છે',
      unpairedStatus: 'જોડાયેલ નથી',
      laptopAddress: 'લેપટોપ IP અને પોર્ટ',
      devicePrefix: 'ફોન પ્રીફિક્સ',
      shopName: 'દુકાન',
      lastSyncedAt: 'છેલ્લું સિંક',
      never: 'ક્યારેય નહીં',
      syncNow: 'હમણાં સિંક કરો',
      syncing: 'સિંક થઈ રહ્યું છે...',
      testPing: 'લેપટોપ કનેક્શન તપાસો',
      checking: 'તપાસી રહ્યા છીએ...',
      pingSuccess: 'લેપટોપ સાથે કનેક્શન સફળ છે અને ટોકન માન્ય છે.',
      syncSuccess: 'ડેટા ડાઉનલોડ થઈ SQLite માં ઓફલાઇન સાચવાયો.',
      scanQrBtn: 'પેરિંગ QR કોડ સ્કેન કરો',
      closeScannerBtn: 'કેમેરા બંધ કરો',
      cameraPermissionTitle: 'કેમેરા પરવાનગી જરૂરી છે',
      cameraPermissionMsg: 'Desktop Settings -> Mobile devices માં બતાવેલ QR સ્કેન કરવા કેમેરા ચાલુ કરો.',
      grantCameraBtn: 'કેમેરા મંજૂરી આપો',
      pasteFallbackLabel: 'અથવા QR JSON અહીં પેસ્ટ કરો:',
      pasteFallbackPlaceholder: '{"ip":"192.168.1.5","port":8787,"token":"...","prefix":"M1","shopName":"..."}',
      pairFromTextBtn: 'JSON વડે પેર કરો',
      unpairBtn: 'ડિવાઇસ અનપેર કરો',
      unpairConfirmTitle: 'આ ફોન અનપેર કરવો છે?',
      unpairConfirmMsg: 'ફોનમાંથી સુરક્ષિત ટોકન અને ઓફલાઇન ડેટા દૂર થશે.',
      cancel: 'રદ કરો',
      appearanceTitle: 'ભાષા અને થીમ',
      languageLabel: 'ભાષા',
      themeLabel: 'થીમ',
      errors: {
        UNREACHABLE: 'લેપટોપ સુધી પહોંચી શકાયું નહીં. ખાતરી કરો કે Shayona Desktop ખુલ્લું છે, બંને ઉપકરણ એક જ Wi-Fi પર છે, અને પોર્ટ 8787 ખુલ્લો છે.',
        SYNC_OFF: 'ડેસ્કટોપ એપમાં મોબાઇલ સિંક બંધ છે. Desktop Settings -> Mobile devices માં ચાલુ કરો.',
        TOKEN_REVOKED: 'આ ફોનનો ટોકન રદ થયેલ છે. અનપેર કરીને ડેસ્કટોપથી નવો QR કોડ સ્કેન કરો.',
        INVALID_RESPONSE: 'લેપટોપ તરફથી અમાન્ય ડેટા મળ્યો.',
        SERVER_ERROR: 'સિંક કરતી વખતે લેપટોપ પર ભૂલ આવી.',
      },
    },
  },
};

export function getTranslations(lang: AppLanguage): MobileTranslation {
  return mobileTranslations[lang];
}
