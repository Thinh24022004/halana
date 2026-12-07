'use client'
/**
 * Lightweight English / Vietnamese translations for the site chrome (header, menus, footer, home hero)
 * and the Settings page. The language comes from Settings → Language & Region.
 */
import { useEffect, useState } from 'react'
import { PREFERENCES_EVENT, readCachedPreferences, type Language, type UserPreferences } from '@/lib/preferences'

const vi: Record<string, string> = {
  // Header / navigation
  Home: 'Trang chủ',
  Restaurants: 'Nhà hàng',
  Categories: 'Danh mục',
  About: 'Giới thiệu',
  Orders: 'Đơn hàng',
  Cart: 'Giỏ hàng',
  'Sign In': 'Đăng nhập',
  'Sign Up': 'Đăng ký',
  Profile: 'Hồ sơ',
  Support: 'Hỗ trợ',
  Settings: 'Cài đặt',
  Favorites: 'Yêu thích',
  Logout: 'Đăng xuất',
  // Footer
  Explore: 'Khám phá',
  'About us': 'Về chúng tôi',
  'Our company': 'Công ty',
  'Contact us': 'Liên hệ',
  Legal: 'Pháp lý',
  Accessibility: 'Trợ năng',
  'Privacy policy': 'Chính sách bảo mật',
  'Terms of use': 'Điều khoản sử dụng',
  'Order delicious food from the best restaurants in Ho Chi Minh City, delivered fast to your door.':
    'Đặt món ngon từ những nhà hàng tốt nhất TP. Hồ Chí Minh, giao nhanh tận nơi.',
  'All rights reserved.': 'Bảo lưu mọi quyền.',
  // Home hero
  'Hot meals delivered in 30 minutes': 'Món nóng giao trong 30 phút',
  'Are you': 'Bạn đang',
  'starving?': 'đói bụng?',
  'Within a few clicks, find meals that are accessible near you': 'Chỉ vài cú nhấp, tìm ngay món ngon gần bạn',
  'Enter your food...': 'Nhập món bạn muốn ăn...',
  Search: 'Tìm kiếm',
  'Find Food': 'Tìm món',
  '50+ Restaurants': '50+ nhà hàng',
  'Free delivery': 'Miễn phí giao hàng',
  '4.8 Avg rating': 'Đánh giá 4.8',
  // Settings page
  'Manage your preferences and account settings': 'Quản lý tuỳ chọn và cài đặt tài khoản của bạn',
  Back: 'Quay lại',
  'Language & Region': 'Ngôn ngữ & khu vực',
  Language: 'Ngôn ngữ',
  Timezone: 'Múi giờ',
  'Menus and the Settings page switch language immediately.': 'Menu và trang Cài đặt đổi ngôn ngữ ngay lập tức.',
  'Order times are shown in this timezone.': 'Thời gian đơn hàng được hiển thị theo múi giờ này.',
  Notifications: 'Thông báo',
  'Email Notifications': 'Thông báo qua email',
  'Master switch for every email below': 'Công tắc chung cho mọi email bên dưới',
  'Push Notifications': 'Thông báo đẩy',
  'Browser pop-ups when your order status changes': 'Cửa sổ thông báo trên trình duyệt khi đơn hàng đổi trạng thái',
  'Order Updates': 'Cập nhật đơn hàng',
  'Confirmed, preparing, on the way, delivered or cancelled': 'Đã xác nhận, đang chuẩn bị, đang giao, đã giao hoặc bị huỷ',
  Promotions: 'Khuyến mãi',
  'Email me when a new voucher is available': 'Gửi email khi có voucher mới',
  Marketing: 'Tin tức',
  'Email me when new restaurants join HanalaFood': 'Gửi email khi có nhà hàng mới tham gia HanalaFood',
  'Privacy & Security': 'Quyền riêng tư & bảo mật',
  'Profile Visibility': 'Hiển thị hồ sơ',
  Public: 'Công khai',
  Private: 'Riêng tư',
  'Your name is shown on your reviews.': 'Tên của bạn hiển thị trên các đánh giá.',
  'Only your initials are shown on your reviews; your avatar is hidden.': 'Đánh giá chỉ hiển thị chữ cái đầu tên; ảnh đại diện bị ẩn.',
  'Data Sharing': 'Chia sẻ dữ liệu',
  'Use my searches to improve "Trending now" suggestions': 'Dùng lượt tìm kiếm của tôi để cải thiện gợi ý "Đang thịnh hành"',
  'Two-Factor Authentication': 'Xác thực hai lớp',
  'Ask for a code sent to your email every time you sign in': 'Yêu cầu mã gửi tới email mỗi lần đăng nhập',
  Appearance: 'Giao diện',
  Theme: 'Chủ đề',
  Light: 'Sáng',
  Dark: 'Tối',
  Auto: 'Tự động',
  'Font Size': 'Cỡ chữ',
  Small: 'Nhỏ',
  Medium: 'Vừa',
  Large: 'Lớn',
  'Reset to Defaults': 'Khôi phục mặc định',
  'All changes are saved automatically.': 'Mọi thay đổi được lưu tự động.',
  'Saving…': 'Đang lưu…',
  Saved: 'Đã lưu',
  'Could not save. Check your connection and try again.': 'Không lưu được. Kiểm tra kết nối và thử lại.',
  'Loading settings...': 'Đang tải cài đặt...',
  'Turn on Email Notifications to receive these.': 'Bật Thông báo qua email để nhận các email này.',
  'Your browser blocked notifications. Allow them in the address bar (🔒) and try again.':
    'Trình duyệt đã chặn thông báo. Hãy cho phép ở thanh địa chỉ (🔒) rồi thử lại.',
  "This browser doesn't support notifications.": 'Trình duyệt này không hỗ trợ thông báo.',
  'Send test notification': 'Gửi thông báo thử',
  'Notifications are working!': 'Thông báo đang hoạt động!',
  'You will see order updates like this one.': 'Bạn sẽ thấy cập nhật đơn hàng giống thế này.',
  'Turn on two-factor authentication': 'Bật xác thực hai lớp',
  'Turn off two-factor authentication': 'Tắt xác thực hai lớp',
  'We sent a 6-digit code to': 'Chúng tôi đã gửi mã 6 số tới',
  'Enter it below to confirm.': 'Nhập mã bên dưới để xác nhận.',
  'Verification code': 'Mã xác minh',
  'Resend code': 'Gửi lại mã',
  Confirm: 'Xác nhận',
  Cancel: 'Huỷ',
  'Enter your current password to turn it off.': 'Nhập mật khẩu hiện tại để tắt.',
  'Current password': 'Mật khẩu hiện tại',
  'Turn off': 'Tắt',
  'Two-factor authentication is on.': 'Đã bật xác thực hai lớp.',
  'Two-factor authentication is off.': 'Đã tắt xác thực hai lớp.',
  'Sending code…': 'Đang gửi mã…',
  'Enter the 6-digit code': 'Nhập mã gồm 6 chữ số',
}

const DICTS: Record<Language, Record<string, string>> = { en: {}, vi }

export function translate(lang: Language, key: string): string {
  return DICTS[lang]?.[key] ?? key
}

/** Re-renders when the language changes. `t('Home')` -> "Trang chủ" in Vietnamese. */
export function useT() {
  const [lang, setLang] = useState<Language>('en')
  useEffect(() => {
    setLang(readCachedPreferences().language)
    const on = (e: Event) => setLang(((e as CustomEvent<UserPreferences>).detail ?? readCachedPreferences()).language)
    window.addEventListener(PREFERENCES_EVENT, on)
    return () => window.removeEventListener(PREFERENCES_EVENT, on)
  }, [])
  return { lang, t: (key: string) => translate(lang, key) }
}
