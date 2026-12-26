/**
 * Names that may not go on a poster. This file only runs on the server.
 * It is careful with real shop names: Chutney House, Gandhi Textiles, Kutty Stores, Bombay Sweets, Matka Kulfi and Dhaba cum Hotel are all fine.
 * Anything it misses, the owner of the site can take down with one click. Add your own words to either list.
 */

/** Refused as a word of its own. */
export const WORDS = new Set((
  "fuck fucker fucking shit shitty cunt fag nazi hitler isis kkk rape rapist sex sexy xxx nude nudes penis vagina boobs tits milf " +
  "chod choot chut lund lavda lavde lawda lawde laude loda lodo lodu gaand gand gandu gaandu raand randi rundi jhant jhaat harami haramkhor bhadwa bhadva otha punda pundai " +
  "चूत लंड लौड़ा लौडा गांड गांडू रंडी भड़वा हरामी લોડો લંડ રાંડ ભડવો"
).split(" "));

/** Refused anywhere, also inside a longer word or with spaces between the letters. Only strings that no honest name contains. */
export const PARTS = (
  "fuck fvck phuck bullshit motherfuck nigger nigga faggot bitch whore slut bastard asshole arsehole dickhead pornhub blowjob childporn callgirl escortservice sattamatka sattaking casino onlyfans " +
  "madarchod maderchod madrchod behenchod bhenchod benchod bhosdi bhosda bhosadi chutiya chutiye chootiya chutya gaandu randikhana bolimaga sulemaga thevidiya terrorist alqaeda taliban " +
  "मादरचोद बहनचोद भेनचोद भोसड़ चूतिया માદરચોદ બહેનચોદ ભોસડી ચોદ"
).split(" ");

/** Well-known companies. Only the name by itself is refused, so "Apple Mobile Repair" is fine. */
export const FAMOUS = new Set((
  "adidas adobe airtel amazon amul anthropic apple bajaj bmw bridgestone burgerking burgerkingindia cadbury castrol chatgpt claude cocacola coke dell disney dominos ducati dunlop facebook fanta ferrari flipkart ford gatorade google gucci harleydavidson heromotocorp honda hondaracing hp hyundai ibm ikea infosys instagram intel iphone jio kawasaki kfc ktm lg louisvuitton lic mahindra marlboro maruti marutisuzuki mastercard mcdonalds mercedes meta michelin microsoft monsterenergy motogp motorola mrf myntra nestle netflix nike nintendo nissan nokia olacabs openai oppo patanjali paytm pepsi pepsico phonepe pirelli playstation porsche puma realme redbull reebok reliance relianceindustries rolex royalenfield samsung sbi shell sony spotify starbucks subway suzuki swiggy tata tatamotors tcs tesla thumsup titan toyota triumph tvs twitter uber visa vivo volkswagen whatsapp wipro xbox xiaomi yamaha youtube zara zomato"
).split(" "));
