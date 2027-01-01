import type { AppLanguage } from '../services/pairingStore';

export interface MobileTranslation {
  appName: string;
  offlineBadge: string;
  tabs: {
    dashboard: string;
    newBill: string;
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
    save: string;
    cancel: string;
    edit: string;
    delete: string;
    add: string;
    optional: string;
    notOnLaptop: string;
    pendingSync: string;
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
    recordPaymentBtn: string;
    payAmountLabel: string;
    payFullBakiBtn: string;
    payDateLabel: string;
    payNotesLabel: string;
    savePaymentBtn: string;
    paymentSaved: string;
  };
  billing: {
    title: string;
    pairRequiredTitle: string;
    pairRequiredMsg: string;
    partyModeLabel: string;
    existingCustomer: string;
    walkInCustomer: string;
    existingBuyer: string;
    walkInName: string;
    walkInPhone: string;
    selectParty: string;
    invoiceDate: string;
    itemsTitle: string;
    pickFromCatalog: string;
    addRowBtn: string;
    itemNamePlaceholder: string;
    qtyLabel: string;
    rateRupeesLabel: string;
    grandTotal: string;
    initialJamaLabel: string;
    fullPaidBtn: string;
    zeroPaidBtn: string;
    remainingBaki: string;
    notesLabel: string;
    saveBillBtn: string;
    savedMsg: string;
  };
  parties: {
    customersTitle: string;
    buyersTitle: string;
    addCustomer: string;
    addBuyer: string;
    editParty: string;
    nameLabel: string;
    phoneLabel: string;
    addressLabel: string;
    deleteConfirmTitle: string;
    deleteConfirmMsg: string;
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
    addProduct: string;
    editProduct: string;
    nameLabel: string;
    unitLabel: string;
    rateLabel: string;
    descLabel: string;
    deleteConfirmTitle: string;
    deleteConfirmMsg: string;
    searchPlaceholder: string;
    rate: string;
    unit: string;
  };
  expenses: {
    title: string;
    addExpense: string;
    editExpense: string;
    dateLabel: string;
    amountLabel: string;
    deleteConfirmTitle: string;
    deleteConfirmMsg: string;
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
    unpairPendingWarning: string;
    pendingCountLabel: string;
    needsAttentionTitle: string;
    needsAttentionEmpty: string;
    conflictBadge: string;
    rejectedBadge: string;
    retryBtn: string;
    dismissBtn: string;
    myVersionLabel: string;
    laptopVersionLabel: string;
    deletedOnLaptop: string;
    keepMineBtn: string;
    keepLaptopBtn: string;
    discardConfirmTitle: string;
    discardConfirmAction: string;
    pendingUnpairPreserved: string;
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
    offlineBadge: 'Offline Billing & Sync',
    tabs: {
      dashboard: 'Dashboard',
      newBill: 'New Bill',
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
      save: 'Save',
      cancel: 'Cancel',
      edit: 'Edit',
      delete: 'Delete',
      add: 'Add',
      optional: 'Optional',
      notOnLaptop: 'Not on laptop',
      pendingSync: 'Pending Sync',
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
      recordPaymentBtn: 'Record Payment (Jama)',
      payAmountLabel: 'Payment Amount (₹)',
      payFullBakiBtn: 'Full Remaining (Baki)',
      payDateLabel: 'Payment Date (YYYY-MM-DD)',
      payNotesLabel: 'Notes (Optional)',
      savePaymentBtn: 'Save Payment Offline',
      paymentSaved: 'Payment saved locally and queued for sync.',
    },
    billing: {
      title: 'New Counter Bill',
      pairRequiredTitle: 'Pair with Desktop First',
      pairRequiredMsg: 'Pair this phone in the Sync tab first so bills receive a unique mobile prefix (e.g. M1-0001).',
      partyModeLabel: 'Party',
      existingCustomer: 'Customer',
      walkInCustomer: 'Walk-In',
      existingBuyer: 'Buyer',
      walkInName: 'Walk-In Customer Name',
      walkInPhone: 'Mobile Number (Optional)',
      selectParty: 'Select party below:',
      invoiceDate: 'Bill Date (YYYY-MM-DD)',
      itemsTitle: 'Bill Items',
      pickFromCatalog: 'Add Product From Catalog',
      addRowBtn: 'Add Item Row',
      itemNamePlaceholder: 'Item description',
      qtyLabel: 'Qty',
      rateRupeesLabel: 'Rate (₹)',
      grandTotal: 'Grand Total',
      initialJamaLabel: 'Initial Payment (Jama ₹)',
      fullPaidBtn: 'Full Paid',
      zeroPaidBtn: 'Zero (Credit)',
      remainingBaki: 'Remaining Baki',
      notesLabel: 'Notes (Optional)',
      saveBillBtn: 'Save Bill Offline',
      savedMsg: 'Bill saved locally and queued for sync.',
    },
    parties: {
      customersTitle: 'Customers',
      buyersTitle: 'Buyers',
      addCustomer: 'Add Customer',
      addBuyer: 'Add Buyer',
      editParty: 'Edit Party',
      nameLabel: 'Name *',
      phoneLabel: 'Mobile (10 digits)',
      addressLabel: 'Address',
      deleteConfirmTitle: 'Delete record?',
      deleteConfirmMsg: 'This will remove the record locally and sync the deletion on next sync.',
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
      addProduct: 'Add Product',
      editProduct: 'Edit Product',
      nameLabel: 'Product Name *',
      unitLabel: 'Unit * (e.g. KG, PCS)',
      rateLabel: 'Selling Rate (₹) *',
      descLabel: 'Description',
      deleteConfirmTitle: 'Delete product?',
      deleteConfirmMsg: 'This will delete the product locally and queue deletion for sync.',
      searchPlaceholder: 'Search products...',
      rate: 'Rate',
      unit: 'Unit',
    },
    expenses: {
      title: 'Expenses',
      addExpense: 'Add Expense',
      editExpense: 'Edit Expense',
      dateLabel: 'Expense Date (YYYY-MM-DD) *',
      amountLabel: 'Amount (₹) *',
      deleteConfirmTitle: 'Delete expense?',
      deleteConfirmMsg: 'This will delete the expense locally and queue deletion for sync.',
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
      unpairConfirmMsg: 'This removes the stored token and clears the cached snapshot.',
      unpairPendingWarning: 'You have unsynced offline changes! Unpairing removes the token, while keeping your pending changes safely stored on this phone until you re-pair and sync.',
      pendingCountLabel: 'Pending Changes to Sync',
      needsAttentionTitle: 'Needs Attention',
      needsAttentionEmpty: 'No conflicts or rejected operations.',
      conflictBadge: 'CONFLICT',
      rejectedBadge: 'REJECTED',
      retryBtn: 'Retry on Next Sync',
      dismissBtn: 'Discard',
      myVersionLabel: 'My Phone',
      laptopVersionLabel: 'Laptop',
      deletedOnLaptop: 'Deleted on laptop',
      keepMineBtn: 'Keep Mine',
      keepLaptopBtn: "Keep Laptop's",
      discardConfirmTitle: 'Confirm Discard',
      discardConfirmAction: 'Discard Permanently',
      pendingUnpairPreserved: 'Unpaired. Pending offline changes were kept safely on this phone.',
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
    offlineBadge: 'ઓફલાઇન બિલિંગ અને સિંક',
    tabs: {
      dashboard: 'ડેશબોર્ડ',
      newBill: 'નવું બિલ',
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
      save: 'સાચવો',
      cancel: 'રદ કરો',
      edit: 'સુધારો',
      delete: 'કાઢી નાખો',
      add: 'ઉમેરો',
      optional: 'મરજિયાત',
      notOnLaptop: 'લેપટોપ પર નથી (Not on laptop)',
      pendingSync: 'સિંક બાકી',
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
      recordPaymentBtn: 'જમા રકમ નોંધો',
      payAmountLabel: 'જમા રકમ (₹)',
      payFullBakiBtn: 'પૂરી બાકી ચૂકવો',
      payDateLabel: 'ચુકવણી તારીખ (YYYY-MM-DD)',
      payNotesLabel: 'નોંધ (મરજિયાત)',
      savePaymentBtn: 'ચુકવણી ઓફલાઇન સાચવો',
      paymentSaved: 'જમા રકમ સ્થાનિક રીતે સાચવાઈ અને સિંક માટે કતારમાં મૂકાઈ.',
    },
    billing: {
      title: 'નવું કાઉન્ટર બિલ',
      pairRequiredTitle: 'પહેલા લેપટોપ સાથે પેર કરો',
      pairRequiredMsg: 'બિલ નંબર (દા.ત. M1-0001) માટે પહેલા સિંક ટેબમાં ફોન પેર કરો.',
      partyModeLabel: 'પાર્ટી',
      existingCustomer: 'ગ્રાહક',
      walkInCustomer: 'વોક-ઇન',
      existingBuyer: 'ખરીદનાર',
      walkInName: 'વોક-ઇન ગ્રાહકનું નામ',
      walkInPhone: 'મોબાઇલ નંબર (મરજિયાત)',
      selectParty: 'નીચેથી પાર્ટી પસંદ કરો:',
      invoiceDate: 'બિલ તારીખ (YYYY-MM-DD)',
      itemsTitle: 'બિલની વસ્તુઓ',
      pickFromCatalog: 'પ્રોડક્ટ યાદીમાંથી ઉમેરો',
      addRowBtn: 'નવી વસ્તુ ઉમેરો',
      itemNamePlaceholder: 'વસ્તુની વિગત',
      qtyLabel: 'જથ્થો',
      rateRupeesLabel: 'ભાવ (₹)',
      grandTotal: 'કુલ રકમ',
      initialJamaLabel: 'શરૂઆતી જમા (₹)',
      fullPaidBtn: 'પૂર્ણ જમા',
      zeroPaidBtn: 'શૂન્ય (બાકી)',
      remainingBaki: 'બાકી રકમ',
      notesLabel: 'નોંધ (મરજિયાત)',
      saveBillBtn: 'બિલ ઓફલાઇન સાચવો',
      savedMsg: 'બિલ ઓફલાઇન સાચવાયું અને સિંક કતારમાં મૂકાયું.',
    },
    parties: {
      customersTitle: 'ગ્રાહકો',
      buyersTitle: 'ખરીદનાર (Buyers)',
      addCustomer: 'નવો ગ્રાહક ઉમેરો',
      addBuyer: 'નવો ખરીદનાર ઉમેરો',
      editParty: 'વિગત સુધારો',
      nameLabel: 'નામ *',
      phoneLabel: 'મોબાઇલ (૧૦ અંક)',
      addressLabel: 'સરનામું',
      deleteConfirmTitle: 'રેકોર્ડ કાઢી નાખવો છે?',
      deleteConfirmMsg: 'આ સ્થાનિક રેકોર્ડ દૂર થશે અને આગામી સિંક પર અપડેટ થશે.',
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
      addProduct: 'નવું પ્રોડક્ટ ઉમેરો',
      editProduct: 'પ્રોડક્ટ સુધારો',
      nameLabel: 'પ્રોડક્ટ નામ *',
      unitLabel: 'એકમ * (દા.ત. KG, PCS)',
      rateLabel: 'વેચાણ ભાવ (₹) *',
      descLabel: 'વર્ણન',
      deleteConfirmTitle: 'પ્રોડક્ટ કાઢી નાખવું છે?',
      deleteConfirmMsg: 'આ પ્રોડક્ટ સ્થાનિક રીતે દૂર થશે અને સિંક પર અપડેટ થશે.',
      searchPlaceholder: 'પ્રોડક્ટ શોધો...',
      rate: 'ભાવ',
      unit: 'એકમ',
    },
    expenses: {
      title: 'ખર્ચા (Expenses)',
      addExpense: 'ખર્ચ ઉમેરો',
      editExpense: 'ખર્ચ સુધારો',
      dateLabel: 'ખર્ચની તારીખ (YYYY-MM-DD) *',
      amountLabel: 'રકમ (₹) *',
      deleteConfirmTitle: 'ખર્ચ કાઢી નાખવો છે?',
      deleteConfirmMsg: 'આ ખર્ચ સ્થાનિક રીતે દૂર થશે અને સિંક પર અપડેટ થશે.',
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
      unpairConfirmMsg: 'ફોનમાંથી સુરક્ષિત ટોકન દૂર થશે.',
      unpairPendingWarning: 'તમારી પાસે હજી સિંક ન થયેલા ફેરફારો છે! અનપેર કરવાથી માત્ર ટોકન દૂર થશે, બાકી રહેલા ફેરફારો ફોનમાં સુરક્ષિત રહેશે.',
      pendingCountLabel: 'સિંક માટે બાકી ફેરફારો',
      needsAttentionTitle: 'ધ્યાન જરૂરી છે (Needs Attention)',
      needsAttentionEmpty: 'કોઈ વિવાદ અથવા અસ્વીકૃત એન્ટ્રી નથી.',
      conflictBadge: 'વિવાદ (CONFLICT)',
      rejectedBadge: 'અસ્વીકૃત (REJECTED)',
      retryBtn: 'ફરી પ્રયાસ કરો',
      dismissBtn: 'કાઢી નાખો',
      myVersionLabel: 'મારો ફોન',
      laptopVersionLabel: 'લેપટોપ',
      deletedOnLaptop: 'લેપટોપ પરથી કાઢી નાખેલ',
      keepMineBtn: 'મારું રાખો',
      keepLaptopBtn: 'લેપટોપનું રાખો',
      discardConfirmTitle: 'કાયમ માટે કાઢી નાખવું છે?',
      discardConfirmAction: 'હા, કાઢી નાખો',
      pendingUnpairPreserved: 'અનપેર થયું. બાકી રહેલા ફેરફારો ફોનમાં સુરક્ષિત રાખેલ છે.',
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
