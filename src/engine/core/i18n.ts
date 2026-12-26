import type { Language } from './types';

export interface Translations {
  title: string;
  subtitle: string;
  play: string;
  freeDrive: string;
  settings: string;
  alphaBadge: string;
  speedUnit: string;
  gear: string;
  air: string;
  fuel: string;
  temp: string;
  engineStart: string;
  engineStop: string;
  parkBrake: string;
  modeAuto: string;
  modeManual: string;
  lights: string;
  lightsOff: string;
  lightsLow: string;
  lightsHigh: string;
  wipers: string;
  horn: string;
  retarder: string;
  hazard: string;
  camera: string;
  camChase: string;
  camInterior: string;
  camHood: string;
  camTopdown: string;
  exitCab: string;
  enterCab: string;
  couple: string;
  uncouple: string;
  walkHint: string;
  couplePrompt: string;
  enterPrompt: string;
  stopToExit: string;
  jackknifeWarn: string;
  lowAirWarn: string;
  coupledToast: string;
  uncoupledToast: string;
  engineOnToast: string;
  engineOffToast: string;
  dockSuccessToast: string;
  language: string;
  controls: string;
  ctrlButtons: string;
  ctrlWheel: string;
  ctrlTilt: string;
  weather: string;
  weatherClear: string;
  weatherWet: string;
  timeOfDay: string;
  autoTime: string;
  quality: string;
  qualLow: string;
  qualMed: string;
  qualHigh: string;
  cargo: string;
  cargoLoaded: string;
  cargoEmpty: string;
  resetTruck: string;
  audio: string;
  audioOn: string;
  audioOff: string;
  close: string;
  driverView: string;
  view1p: string;
  view3p: string;
  zoneDepot: string;
  zoneHighway: string;
  zoneHill: string;
  zoneBumps: string;
  zoneSlalom: string;
}

export const STRINGS: Record<Language, Translations> = {
  ar: {
    title: 'ATLAS HAUL',
    subtitle: 'محاكي الشاحنات الأوروبية — البنية الأساسية الفيزيائية',
    play: 'انطلق الآن',
    freeDrive: 'قيادة حرة',
    settings: 'الإعدادات',
    alphaBadge: 'ALPHA 0.1',
    speedUnit: 'كم/س',
    gear: 'الترس',
    air: 'هواء',
    fuel: 'وقود',
    temp: 'حرارة',
    engineStart: 'تشغيل',
    engineStop: 'إيقاف',
    parkBrake: 'يد',
    modeAuto: 'تلقائي',
    modeManual: 'يدوي',
    lights: 'أضواء',
    lightsOff: 'مطفأة',
    lightsLow: 'منخفض',
    lightsHigh: 'عالي',
    wipers: 'مساحات',
    horn: 'بوق',
    retarder: 'مهدئ',
    hazard: 'رباعي',
    camera: 'كاميرا',
    camChase: 'خارجية',
    camInterior: 'مقصورة',
    camHood: 'غطاء',
    camTopdown: 'علوية',
    exitCab: 'نزول',
    enterCab: 'صعود',
    couple: 'ربط',
    uncouple: 'فصل',
    walkHint: 'اسحب للتحرك · اسحب يمين الشاشة للالتفات',
    couplePrompt: 'ربط / فصل المقطورة',
    enterPrompt: 'الدخول إلى المقصورة',
    stopToExit: 'أوقف الشاحنة أولاً (< 3 كم/س)',
    jackknifeWarn: 'تحذير التفاف خطير!',
    lowAirWarn: 'ضغط الهواء منخفض!',
    coupledToast: 'تم ربط المقطورة بالسرج بنجاح',
    uncoupledToast: 'تم فصل المقطورة وإنزال القوائم',
    engineOnToast: 'تم تشغيل محرك الديزل 12.8 لتر',
    engineOffToast: 'تم إيقاف المحرك',
    dockSuccessToast: 'وقوف ممتاز عند رصيف التحميل!',
    language: 'اللغة',
    controls: 'نظام التوجيه',
    ctrlButtons: 'أزرار لمس',
    ctrlWheel: 'عجلة قيادة',
    ctrlTilt: 'إمالة الهاتف',
    weather: 'حالة الطريق',
    weatherClear: 'جاف',
    weatherWet: 'مبتل',
    timeOfDay: 'الوقت',
    autoTime: 'تبديل تلقائي',
    quality: 'جودة الرسوم',
    qualLow: 'منخفضة',
    qualMed: 'متوسطة',
    qualHigh: 'عالية',
    cargo: 'الحمولة',
    cargoLoaded: 'محملة (14.5 طن)',
    cargoEmpty: 'فارغة',
    resetTruck: 'إعادة تموضع الشاحنة',
    audio: 'الصوت',
    audioOn: 'مفعل',
    audioOff: 'مكتوم',
    close: 'إغلاق',
    driverView: 'منظور السائق',
    view1p: 'منظور أول',
    view3p: 'منظور ثالث',
    zoneDepot: 'المستودع والرصيف',
    zoneHighway: 'الطريق السريع',
    zoneHill: 'اختبار المرتفعات',
    zoneBumps: 'حلبة المطبات والتعليق',
    zoneSlalom: 'ساحة المناورة',
  },
  en: {
    title: 'ATLAS HAUL',
    subtitle: 'European Truck Simulator — Core Physics Alpha',
    play: 'DRIVE NOW',
    freeDrive: 'Free Drive',
    settings: 'Settings',
    alphaBadge: 'ALPHA 0.1',
    speedUnit: 'km/h',
    gear: 'GEAR',
    air: 'AIR',
    fuel: 'FUEL',
    temp: 'TEMP',
    engineStart: 'START',
    engineStop: 'STOP',
    parkBrake: 'PARK',
    modeAuto: 'AUTO',
    modeManual: 'MAN',
    lights: 'Lights',
    lightsOff: 'OFF',
    lightsLow: 'LOW',
    lightsHigh: 'HIGH',
    wipers: 'Wipers',
    horn: 'HORN',
    retarder: 'RET',
    hazard: 'HAZ',
    camera: 'CAM',
    camChase: 'Chase',
    camInterior: 'Cockpit',
    camHood: 'Hood',
    camTopdown: 'Dock',
    exitCab: 'EXIT',
    enterCab: 'ENTER',
    couple: 'COUPLE',
    uncouple: 'DETACH',
    walkHint: 'Left pad to walk · Drag right side to look',
    couplePrompt: 'Couple / Detach Trailer',
    enterPrompt: 'Enter Cab',
    stopToExit: 'Stop truck first (< 3 km/h)',
    jackknifeWarn: 'JACKKNIFE WARNING!',
    lowAirWarn: 'LOW AIR PRESSURE!',
    coupledToast: 'Trailer locked on 5th wheel',
    uncoupledToast: 'Trailer detached — landing gear down',
    engineOnToast: '12.8L Turbo-Diesel started',
    engineOffToast: 'Engine stopped',
    dockSuccessToast: 'Great alignment at loading bay!',
    language: 'Language',
    controls: 'Steering',
    ctrlButtons: 'Buttons',
    ctrlWheel: 'Wheel',
    ctrlTilt: 'Tilt',
    weather: 'Road Grip',
    weatherClear: 'Dry',
    weatherWet: 'Wet',
    timeOfDay: 'Time',
    autoTime: 'Auto Cycle',
    quality: 'Graphics',
    qualLow: 'Low',
    qualMed: 'Medium',
    qualHigh: 'High',
    cargo: 'Trailer Load',
    cargoLoaded: 'Loaded (14.5t)',
    cargoEmpty: 'Empty',
    resetTruck: 'Reset Position',
    audio: 'Sound',
    audioOn: 'On',
    audioOff: 'Muted',
    close: 'Close',
    driverView: 'Driver View',
    view1p: '1st Person',
    view3p: '3rd Person',
    zoneDepot: 'Logistics Depot',
    zoneHighway: 'Highway Loop',
    zoneHill: 'Hill Grade Test',
    zoneBumps: 'Suspension Gauntlet',
    zoneSlalom: 'Handling Pad',
  },
};
