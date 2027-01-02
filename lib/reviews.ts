/**
 * HAFIZ NUTS - customer reviews.
 *
 * The database is the source of truth; the list below seeds it once. Real
 * customer words, quoted exactly as sent: only add reviews customers gave.
 */
export type Review = { quote: string; name: string; city: string; rating: number };

/* Shown as written; Urdu text is detected and laid out right to left. */
export const isUrdu = (text: string) => /^[^A-Za-z]*[\u0600-\u06FF]/.test(text);

export const SEED_REVIEWS: readonly Review[] = [
  {
    quote:
      "Bhai…mashallah bhot hi zbardast or Allla-Quality ha…jazakAllah hiil khair🙂",
    name: "Wajahat",
    city: "Rahim Yar Khan",
    rating: 5,
  },
  {
    quote:
      "Aoa\ndry fruits box bht hi yummy and healthy thy.. or honey ki quantity b kafi achi thi.. Allah pak ap k kam mn barkat dalen",
    name: "Ayesha",
    city: "Rahim Yar Khan",
    rating: 5,
  },
  {
    quote:
      "Dry fruits with honey ka combo lajawab hai, freshness aur quality 10/10 hai. Healthy, tasty aur energy se bharpoor - highly recommended!",
    name: "Zainab",
    city: "Rahim Yar Khan",
    rating: 5,
  },
  {
    quote:
      "I ordered six boxes of mixed nuts - one without honey and one with honey, and I absolutely loved both! They are super crunchy, crispy, fresh, and delicious. The honey-coated nuts have such a lovely taste, while the plain ones are equally enjoyable. I really had a great time eating them! Everything was neatly packed, clean, and hygienic, which I really appreciate. Overall, I’m very happy with my order and would definitely recommend them. ❤️",
    name: "Umme Mustafa",
    city: "Rahim Yar Khan",
    rating: 5,
  },
  {
    quote:
      "ڈرائی فروٹ کا معیار واقعی بہترین ہے۔ تمام آئٹمز تازہ، صاف ستھرے اور اچھی کوالٹی کے تھے۔ پیکنگ بھی بہت مناسب اور محفوظ تھی، جس کی وجہ سے پروڈکٹ بہترین حالت میں موصول ہوا۔ مجموعی طور پر معیار، ذائقہ اور سروس سے مکمل اطمینان ہوا۔ ⭐⭐⭐⭐⭐",
    name: "Anam",
    city: "Rahim Yar Khan",
    rating: 5,
  },
  {
    quote:
      "ماشاءاللہ، ڈرائی فروٹ واقعی بہت اچھے اور تازہ تھے۔ ذائقہ اتنا اچھا تھا کہ کھا کر دل خوش ہوگیا۔ ❤️ پیکنگ بھی بہت پیاری اور صاف تھی۔ اچھی کوالٹی کی چیز مناسب انداز میں ملے تو دوبارہ آرڈر کرنے کو دل کرتا ہے۔ ان شاء اللہ دوبارہ بھی ضرور آرڈر کروں گی۔ بہت شکریہ! 🌸",
    name: "Anam",
    city: "Rahim Yar Khan",
    rating: 5,
  },
];
