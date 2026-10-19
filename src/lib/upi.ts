// Opens any UPI app (GPay, PhonePe, Paytm, BHIM…) with the payment filled in.
// If the phone has no UPI app, the UPI ID is copied instead so it can be pasted.
import { Linking } from 'react-native';
import * as Clipboard from 'expo-clipboard';

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export async function payByUpi(upiId: string, payeeName: string, amount: number, note: string): Promise<'opened' | 'copied'> {
  const url = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note.slice(0, 50))}`;
  try {
    await Linking.openURL(url);
    return 'opened';
  } catch {
    await Clipboard.setStringAsync(upiId);
    return 'copied';
  }
}
