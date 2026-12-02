// ============================================================
//  ЕДИНАЯ КОНФИГУРАЦИЯ ПРОЕКТА
// ============================================================
window.APP_CONFIG = {
    firebase: {
        apiKey: "AIzaSyA9KEatiQaV2LE-FXRzBpWsKtCSVGHw6Jo",
        authDomain: "topshop-vape.firebaseapp.com",
        projectId: "topshop-vape",
        storageBucket: "topshop-vape.firebasestorage.app",
        messagingSenderId: "278832528567",
        appId: "1:278832528567:web:e0449441cb6a425248a132"
    },

    adminIds: [1043651673, 8857902274],
    managerUsername: "Vobla_manager",

    // Fallback-картинки для плиток каталога.
    // Основные берутся из Firestore (коллекция categories),
    // а если там пусто — используется это.
    categoryImages: {
    pod: "",
    disposable: "",
    liquid: "",
    coils: "",
    snus: ""
},

    useCloudFunction: false,
    orderFunctionUrl: "https://us-central1-topshop-vape.cloudfunctions.net/processOrder",

    currency: "BYN",

    pickup: {
        address: "Грин Варшавский",
        workHours: "12:00 – 21:00",
        slots: ["12:00", "14:00", "16:00", "17:30", "21:00"]
    },

    delivery: {
        from: "12:00",
        to: "23:00",
        etaHours: 2,
        freeIfLate: true,
        note: "Доставка 12:00–23:00. В течение 2 часов с момента заказа. Если позже — бесплатно."
    }
};