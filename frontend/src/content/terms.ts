/**
 * Terms of service and privacy policy shown on /terms (PG-76, D-067). Bundled with the app.
 * TERMS_VERSION must equal the server's TERMS_VERSION (D-082); shop.accept_terms sends it.
 *
 * DRAFT: placeholder text until the lawyer-reviewed terms are ready (D-067 requires a review against
 * Bangladesh's data protection rules before launch). Replace the text and the version together,
 * and change the backend's TERMS_VERSION in the same release.
 */
export const TERMS_VERSION = "2026-12-draft";

type Section = { heading: string; body: string };

export const termsSections: Record<"en" | "bn", Section[]> = {
  en: [
    {
      heading: "Draft",
      body: "This is a draft for development and testing. The final terms of service and privacy policy will replace it before launch.",
    },
    {
      heading: "Your shop's data",
      body: "The shop owns the data it enters: products, stock, sales, customers and suppliers. It is kept to provide the service and is not sold.",
    },
    {
      heading: "Accounts and access",
      body: "Owners decide who works in the shop and what each person may do. Keep passwords and PINs private; actions taken with them are the account holder's responsibility.",
    },
    {
      heading: "Customers' personal data",
      body: "Collect only the customer details you need, such as a mobile number for credit or loyalty, and remove them when a customer asks.",
    },
  ],
  bn: [
    {
      heading: "খসড়া",
      body: "এটি উন্নয়ন ও পরীক্ষার জন্য একটি খসড়া। চালুর আগে চূড়ান্ত সেবার শর্তাবলি ও গোপনীয়তা নীতি এর জায়গা নেবে।",
    },
    {
      heading: "আপনার দোকানের তথ্য",
      body: "দোকান যে তথ্য দেয় তার মালিক দোকান: পণ্য, স্টক, বিক্রি, গ্রাহক ও সরবরাহকারী। সেবা দেওয়ার জন্যই তা রাখা হয় এবং বিক্রি করা হয় না।",
    },
    {
      heading: "অ্যাকাউন্ট ও প্রবেশাধিকার",
      body: "কে দোকানে কাজ করবেন এবং কে কী করতে পারবেন, তা মালিক ঠিক করেন। পাসওয়ার্ড ও পিন গোপন রাখুন; এগুলো দিয়ে করা কাজের দায় অ্যাকাউন্টধারীর।",
    },
    {
      heading: "গ্রাহকের ব্যক্তিগত তথ্য",
      body: "শুধু প্রয়োজনীয় তথ্য নিন, যেমন বাকি বা লয়্যালটির জন্য মোবাইল নম্বর, এবং গ্রাহক চাইলে তা মুছে দিন।",
    },
  ],
};
