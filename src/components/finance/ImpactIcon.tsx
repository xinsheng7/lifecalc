import { Wallet, CalendarCheck, ShoppingBag, TrendingUp, Car, Smartphone, Laptop, Plane, ReceiptText, Pencil, Camera, Speaker, Headphones, Wifi } from 'lucide-react';
type ImpactIconName = 'wallet' | 'calendar' | 'shopping' | 'trend' | 'car' | 'phone' | 'laptop' | 'plane' | 'receipt' | 'edit' | 'camera' | 'speaker' | 'headphones' | 'wifi';
const impactIcons: Record<ImpactIconName, typeof Wallet> = { wallet: Wallet, calendar: CalendarCheck, shopping: ShoppingBag, trend: TrendingUp, car: Car, phone: Smartphone, laptop: Laptop, plane: Plane, receipt: ReceiptText, edit: Pencil, camera: Camera, speaker: Speaker, headphones: Headphones, wifi: Wifi };
export function ImpactIcon({ name }: { name: ImpactIconName }) { const Icon = impactIcons[name]; return <Icon aria-hidden="true" className="impact-icon" data-icon={name} strokeWidth={1.7} />; }
// Names are matched by broad product category; unmatched wishlist items use a shopping bag.
const categoryMatchers: ReadonlyArray<[RegExp, ImpactIconName]> = [
  [/camera|photography|webcam|dslr|mirrorless/i, 'camera'],
  [/headphones?|headsets?|earbuds?|earphones?|airpods?/i, 'headphones'],
  [/speaker|soundbar|subwoofer|sound system/i, 'speaker'],
  [/wi[ -]?fi|router|mesh|deco|network/i, 'wifi'],
  [/\bcar\b|vehicle|automobile/i, 'car'],
  [/phone|mobile|smartphone/i, 'phone'],
  [/laptop|computer|notebook|macbook/i, 'laptop'],
  [/holiday|travel|flight/i, 'plane'],
];
export function categoryIcon(name: string, fallback: ImpactIconName = 'shopping'): ImpactIconName { return categoryMatchers.find(([pattern]) => pattern.test(name))?.[1] ?? fallback; }

