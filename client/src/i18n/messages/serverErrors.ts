import { defineArea } from './define';

/**
 * Messages the server sends by key (`AppError.withKey`, permission decisions). The server keeps
 * the Uzbek text as a fallback; the client shows these in the current language.
 */
export const serverErrors = defineArea(
  {
    'srv.perm.monthLocked': "Bu oy yopilgan. O'zgartirish uchun superadmin oyni ochishi kerak",
    'srv.perm.viewOnly': "Sizda faqat ko'rish huquqi bor",
    'srv.perm.noBrigade': 'Sizga brigada biriktirilmagan',
    'srv.perm.otherBrigadeEdit': "Boshqa brigadaning ma'lumotlarini o'zgartira olmaysiz",
    'srv.perm.shiftNotStarted': "Hali boshlanmagan smena uchun ma'lumot kiritib bo'lmaydi",
    'srv.perm.scheduledOther': "Jadval bo'yicha bu smenada {brigade}-brigada ishlaydi",
    'srv.perm.attendanceRole': "Tabelni faqat brigadir va admin o'zgartiradi",
    'srv.perm.attendanceOther': "Boshqa brigadaning tabelini o'zgartira olmaysiz",
    'srv.perm.receiptsRole': 'Xom ashyo kirimini faqat admin va ishlab chiqarish direktori kiritadi',
    'srv.perm.warehouseRole': "Ombor ma'lumotlarini faqat superadmin va ishlab chiqarish direktori kiritadi",
    'srv.perm.salesRole': "Sotuvni faqat admin, ombor mudiri va sotuv bo'limi kiritadi",
    'srv.perm.denied': "Ruxsat yo'q",

    'srv.nf.generic': "Ma'lumot topilmadi",
    'srv.nf.worker': 'Xodim topilmadi',
    'srv.nf.raw': 'Xom ashyo topilmadi',
    'srv.nf.product': 'Mahsulot topilmadi',
    'srv.nf.user': 'Foydalanuvchi topilmadi',
    'srv.perm.adminLocked': "Adminning ruxsatlarini o'zgartirib bo'lmaydi",
    'srv.nf.receipt': 'Kirim topilmadi',
    'srv.nf.sale': 'Sotuv topilmadi',
    'srv.nf.spare': 'Ehtiyot qism topilmadi',
    'srv.nf.move': 'Yozuv topilmadi',

    'srv.att.maxWorkers': "Brigadada {max} tadan ortiq xodim bo'lishi mumkin emas",
    'srv.att.future': "Kelajak sanasiga belgi qo'yib bo'lmaydi",
    'srv.att.notInBrigade': 'Xodim bu brigadaga tegishli emas',
    'srv.att.otherView': "Boshqa brigadaning tabelini ko'ra olmaysiz",

    'srv.cat.maxAlloc': "Mahsulotlar varag'ida ko'pi bilan {max} ta xom ashyo ustuni bo'ladi",
    'srv.cat.rawDup': 'Xom ashyo takrorlandi',

    'srv.rcp.range': "Davr boshi oxiridan keyin bo'lishi mumkin emas",
    'srv.rcp.tooLong': 'Davr juda uzun: qisqaroq davr tanlang',

    'srv.sale.cancelledEdit': "Bekor qilingan sotuvni o'zgartirib bo'lmaydi",
    'srv.sale.otherMonth': "Sana boshqa oyga o'tkazilmaydi: sotuvni bekor qilib, yangisini kiriting",
    'srv.sale.alreadyCancelled': 'Sotuv allaqachon bekor qilingan',
    'srv.sale.deleteRole': "Nakladnoyni faqat admin o'chira oladi",
    'srv.sale.noTelegram': "Telegram profilga ulanmagan: Profil sahifasida «Telegramni ulash» tugmasini bosing",
    'srv.sale.telegramFailed': "Telegramga yuborib bo'lmadi, birozdan so'ng qayta urinib ko'ring",
    'srv.sale.noStock': "Omborda yetarli tayyor mahsulot yo'q. {items}",

    'srv.shift.otherView': "Bu brigadaning ma'lumotlarini ko'ra olmaysiz",
    'srv.shift.unknownItem': "Ro'yxatda yo'q xom ashyo yoki mahsulot yuborildi",

    'srv.spare.writeRole': "Ichki omborni faqat ombor egasi va admin o'zgartiradi",
    'srv.spare.duplicate': '"{name}" ro\'yxatda allaqachon bor',
    'srv.spare.itemChange': "Yozuvning ehtiyot qismini o'zgartirib bo'lmaydi: o'chirib, yangisini kiriting",
    'srv.spare.negative': 'Qoldiq minusga tushadi ({date}): {name} omborda yetarli emas',

    'srv.tg.notConfigured': 'Telegram bot hali sozlanmagan',
    'srv.tg.forbidden': "Ruxsat yo'q",
    'srv.tg.cronNotConfigured': 'Cron sozlanmagan',
    'srv.tg.rateLimited': "Juda ko'p urinish. Birozdan so'ng qayta urinib ko'ring",

    'srv.usr.loginTaken': 'Bu login band',
    'srv.usr.selfDemote': "O'zingizni o'chira yoki rolingizni pasaytira olmaysiz",
    'srv.usr.brigadeRequired': 'Brigadirga brigada tanlang',
    'srv.usr.selfDelete': "O'zingizni o'chira olmaysiz",

    'srv.wh.monthLocked': 'Bu oy yopilgan. Avval oyni oching',

    'srv.set.inUse': "{name}: ma'lumot yoki foydalanuvchi bor, o'chirish o'rniga nofaol qiling",
    'srv.set.conflict': "Sozlamalar boshqa admin tomonidan o'zgartirilgan, sahifani yangilang",
    'srv.set.noBrigade': "{brigade}-brigada sozlamalarda yo'q",
    'srv.set.inactive': '{name} nofaol',
  },
  {
    'srv.perm.monthLocked': 'Этот месяц закрыт. Чтобы вносить изменения, суперадмин должен открыть месяц',
    'srv.perm.viewOnly': 'У вас есть право только на просмотр',
    'srv.perm.noBrigade': 'Вам не назначена бригада',
    'srv.perm.otherBrigadeEdit': 'Вы не можете изменять данные другой бригады',
    'srv.perm.shiftNotStarted': 'Нельзя вводить данные за смену, которая ещё не началась',
    'srv.perm.scheduledOther': 'По графику в эту смену работает бригада {brigade}',
    'srv.perm.attendanceRole': 'Табель изменяют только бригадир и администратор',
    'srv.perm.attendanceOther': 'Вы не можете изменять табель другой бригады',
    'srv.perm.receiptsRole': 'Приход сырья вносят только администратор и директор по производству',
    'srv.perm.warehouseRole': 'Данные склада вносят только суперадмин и директор по производству',
    'srv.perm.salesRole': 'Продажи вносят только администратор, заведующий складом и отдел продаж',
    'srv.perm.denied': 'Нет доступа',

    'srv.nf.generic': 'Данные не найдены',
    'srv.nf.worker': 'Работник не найден',
    'srv.nf.raw': 'Сырьё не найдено',
    'srv.nf.product': 'Продукт не найден',
    'srv.nf.user': 'Пользователь не найден',
    'srv.perm.adminLocked': 'Права администратора нельзя менять',
    'srv.nf.receipt': 'Приход не найден',
    'srv.nf.sale': 'Продажа не найдена',
    'srv.nf.spare': 'Запчасть не найдена',
    'srv.nf.move': 'Запись не найдена',

    'srv.att.maxWorkers': 'В бригаде не может быть больше {max} работников',
    'srv.att.future': 'Нельзя ставить отметку на будущую дату',
    'srv.att.notInBrigade': 'Работник не относится к этой бригаде',
    'srv.att.otherView': 'Вы не можете смотреть табель другой бригады',

    'srv.cat.maxAlloc': 'В листе продукции может быть не более {max} столбцов сырья',
    'srv.cat.rawDup': 'Сырьё повторяется',

    'srv.rcp.range': 'Начало периода не может быть позже его конца',
    'srv.rcp.tooLong': 'Период слишком длинный: выберите более короткий',

    'srv.sale.cancelledEdit': 'Отменённую продажу изменить нельзя',
    'srv.sale.otherMonth': 'Дату нельзя перенести в другой месяц: отмените продажу и введите новую',
    'srv.sale.alreadyCancelled': 'Продажа уже отменена',
    'srv.sale.deleteRole': 'Накладную может удалить только администратор',
    'srv.sale.noTelegram': 'Telegram не привязан к профилю: нажмите «Привязать Telegram» на странице профиля',
    'srv.sale.telegramFailed': 'Не удалось отправить в Telegram, попробуйте чуть позже',
    'srv.sale.noStock': 'На складе недостаточно готовой продукции. {items}',

    'srv.shift.otherView': 'Вы не можете смотреть данные этой бригады',
    'srv.shift.unknownItem': 'Отправлено сырьё или продукт, которых нет в списке',

    'srv.spare.writeRole': 'Внутренний склад изменяют только его хозяин и администратор',
    'srv.spare.duplicate': '«{name}» уже есть в списке',
    'srv.spare.itemChange': 'Запчасть в записи изменить нельзя: удалите запись и введите новую',
    'srv.spare.negative': 'Остаток станет отрицательным ({date}): {name}, на складе недостаточно',

    'srv.tg.notConfigured': 'Telegram-бот ещё не настроен',
    'srv.tg.forbidden': 'Нет доступа',
    'srv.tg.cronNotConfigured': 'Cron не настроен',
    'srv.tg.rateLimited': 'Слишком много попыток. Повторите чуть позже',

    'srv.usr.loginTaken': 'Этот логин занят',
    'srv.usr.selfDemote': 'Вы не можете удалить себя или понизить свою роль',
    'srv.usr.brigadeRequired': 'Выберите бригаду для бригадира',
    'srv.usr.selfDelete': 'Вы не можете удалить себя',

    'srv.wh.monthLocked': 'Этот месяц закрыт. Сначала откройте месяц',

    'srv.set.inUse': '{name}: есть данные или пользователи, сделайте бригаду неактивной вместо удаления',
    'srv.set.conflict': 'Настройки изменил другой администратор, обновите страницу',
    'srv.set.noBrigade': 'Бригады {brigade} нет в настройках',
    'srv.set.inactive': '{name} неактивна',
  },
  {
    'srv.perm.monthLocked': 'This month is closed. The superadmin must reopen it before changes can be made',
    'srv.perm.viewOnly': 'You have view-only access',
    'srv.perm.noBrigade': 'No brigade is assigned to you',
    'srv.perm.otherBrigadeEdit': "You cannot change another brigade's data",
    'srv.perm.shiftNotStarted': 'You cannot enter data for a shift that has not started yet',
    'srv.perm.scheduledOther': 'According to the schedule, brigade {brigade} works this shift',
    'srv.perm.attendanceRole': 'Only the brigadier and the admin can change the timesheet',
    'srv.perm.attendanceOther': "You cannot change another brigade's timesheet",
    'srv.perm.receiptsRole': 'Only the admin and the production director can enter raw-material receipts',
    'srv.perm.warehouseRole': 'Only the superadmin and the production director can enter warehouse data',
    'srv.perm.salesRole': 'Only the admin, the warehouse manager and the sales department can enter sales',
    'srv.perm.denied': 'Access denied',

    'srv.nf.generic': 'Data not found',
    'srv.nf.worker': 'Worker not found',
    'srv.nf.raw': 'Raw material not found',
    'srv.nf.product': 'Product not found',
    'srv.nf.user': 'User not found',
    'srv.perm.adminLocked': "The admin's permissions cannot be changed",
    'srv.nf.receipt': 'Receipt not found',
    'srv.nf.sale': 'Sale not found',
    'srv.nf.spare': 'Spare part not found',
    'srv.nf.move': 'Record not found',

    'srv.att.maxWorkers': 'A brigade cannot have more than {max} workers',
    'srv.att.future': 'You cannot mark a future date',
    'srv.att.notInBrigade': 'The worker does not belong to this brigade',
    'srv.att.otherView': "You cannot view another brigade's timesheet",

    'srv.cat.maxAlloc': 'The products sheet can have at most {max} raw-material columns',
    'srv.cat.rawDup': 'The raw material is repeated',

    'srv.rcp.range': 'The start of the period cannot be after its end',
    'srv.rcp.tooLong': 'The period is too long: choose a shorter one',

    'srv.sale.cancelledEdit': 'A cancelled sale cannot be changed',
    'srv.sale.otherMonth': 'The date cannot be moved to another month: cancel the sale and enter a new one',
    'srv.sale.alreadyCancelled': 'The sale is already cancelled',
    'srv.sale.deleteRole': 'Only the admin can delete a delivery note',
    'srv.sale.noTelegram': 'Telegram is not linked to your profile: press "Link Telegram" on the profile page',
    'srv.sale.telegramFailed': 'Could not send to Telegram, try again in a moment',
    'srv.sale.noStock': 'Not enough finished goods in stock. {items}',

    'srv.shift.otherView': "You cannot view this brigade's data",
    'srv.shift.unknownItem': 'A raw material or product that is not on the list was sent',

    'srv.spare.writeRole': 'Only the warehouse owner and the admin can change the internal warehouse',
    'srv.spare.duplicate': '"{name}" is already on the list',
    'srv.spare.itemChange': "The record's spare part cannot be changed: delete it and enter a new one",
    'srv.spare.negative': 'The balance would go negative ({date}): {name}, not enough in stock',

    'srv.tg.notConfigured': 'The Telegram bot is not set up yet',
    'srv.tg.forbidden': 'Access denied',
    'srv.tg.cronNotConfigured': 'Cron is not configured',
    'srv.tg.rateLimited': 'Too many attempts. Try again in a moment',

    'srv.usr.loginTaken': 'This login is taken',
    'srv.usr.selfDemote': 'You cannot delete yourself or lower your own role',
    'srv.usr.brigadeRequired': 'Select a brigade for the brigadier',
    'srv.usr.selfDelete': 'You cannot delete yourself',

    'srv.wh.monthLocked': 'This month is closed. Reopen the month first',

    'srv.set.inUse': '{name}: it has data or users, make it inactive instead of deleting',
    'srv.set.conflict': 'The settings were changed by another admin, refresh the page',
    'srv.set.noBrigade': 'Brigade {brigade} is not in the settings',
    'srv.set.inactive': '{name} is inactive',
  },
);
