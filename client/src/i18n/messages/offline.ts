import { defineArea } from './define';

/** Shift reports saved on the phone while there is no connection, and sent later. */
export const offline = defineArea(
  {
    'offline.savedOffline': "Internet yo'q: hisobot telefonga saqlandi, aloqa tiklanganda o'zi yuboriladi",
    'offline.pending': "Yuborilmagan hisobotlar: {count}. Aloqa tiklanganda o'zi yuboriladi.",
    'offline.sendNow': 'Hozir yuborish',
    'offline.sent': 'Telefonda saqlangan hisobotlar yuborildi',
    'offline.failed': 'Telefonda saqlangan hisobot qabul qilinmadi ({date}, {reason}). Uni qayta kiriting.',
  },
  {
    'offline.savedOffline': 'Нет интернета: отчёт сохранён в телефоне и отправится сам, когда появится связь',
    'offline.pending': 'Неотправленных отчётов: {count}. Они уйдут сами, когда появится связь.',
    'offline.sendNow': 'Отправить сейчас',
    'offline.sent': 'Сохранённые в телефоне отчёты отправлены',
    'offline.failed': 'Сохранённый в телефоне отчёт не принят ({date}, {reason}). Введите его заново.',
  },
  {
    'offline.savedOffline': 'No connection: the report is saved on the phone and will be sent when it is back',
    'offline.pending': 'Reports not sent yet: {count}. They are sent automatically when the connection is back.',
    'offline.sendNow': 'Send now',
    'offline.sent': 'The reports saved on the phone were sent',
    'offline.failed': 'A report saved on the phone was refused ({date}, {reason}). Enter it again.',
  },
);
