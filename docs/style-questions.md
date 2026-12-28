# Style questions

A short questionnaire that teaches the stylist about each person, so she doesn't
have to press "Change it" and ask for a sweater every time.

## How it should work

Decided:

- Each account has its own answers.
- Every question can be skipped, and so can the whole thing.
- It can be opened again later to change any answer.
- Women's and men's clothes get different questions.
- In English, like the rest of the app. If Spanish comes, it is one switch for the
  whole app, not only for these questions.
- The temperature questions come first. They replace "do you get cold easily?",
  which means something different to everyone.

Built this way, to confirm by using it:

- **When:** offered once, before the first outfit ideas. Skipping it hides the
  offer. After that it is a link next to "Always keep in mind", and in the menu.
- **How:** one question per screen, answered by tapping, with **Skip** always
  visible. Eleven questions for women's clothes, ten
  for men's, or fourteen for "Both" or "Other".
- **Where the answers go:** saved on their own and shown as a short summary next
  to "Always keep in mind". If they were written into that box, changing an
  answer later could overwrite her own notes. The AI gets both.
- **Who wins:** what she types for an event, then her own notes, then these
  answers. "I want to wear heels tonight" beats "I never wear heels".
- **"Other" on every question:** opens a box for an answer in her own words, which
  the AI reads as written. For "Whose clothes", it leads to all the questions.
- **Skipped means unknown.** The AI is told nothing about it, and doesn't guess.

## 1. Which questions to ask

**Whose clothes do you mostly wear?** Women's · Men's · Both

It asks about clothes because that is what changes the questions. "Both" gets
all of them. Skipping it gives only the ones for everyone.

## 2. For everyone

### Temperature

Answers: 25 °C · 22 °C · 19 °C · 16 °C · 13 °C · 10 °C · Only colder than 10 °C · Never

1. **Below what temperature do you put on a sweater?**
2. **Below what temperature do you put on a jacket?**
3. **Below what temperature do you wear both, a sweater and a jacket?**
4. **Below what temperature is a light jacket, on its own, not enough?**
   Same answers, but the last one is "It always is enough". Each jacket and knit
   in the closet is light, medium or warm.
5. **Above what temperature is it too hot for long sleeves?**
   Answers: 22 °C · 25 °C · 28 °C · 31 °C · It never is

The forecast already gives the AI the "feels like" temperature for morning,
afternoon and evening, so these compare directly. A date night should go by the
evening.

### Taste

6. **How do you like to dress?** Up to three.
   Relaxed · Classic · Elegant · Sporty · Romantic · Edgy · Minimal · Colorful

## 3. Women's clothes

7. **How do you feel about heels?**
   Love them · Low or block heels only · Only for special events · Never
8. **How often would you wear a dress?**
   Any day · Mostly for events · Hardly ever · Never
9. **How often would you wear a skirt?**
   Same answers as the dress.
10. **Below what temperature do you want your legs covered?**
   Same answers as the sweater, plus "Always". Covered doesn't mean trousers: the
   stylist is told that a long dress or skirt, or tights, count too.

## 4. Men's clothes

7. **How do you like to wear a button-up shirt?**
   Tucked in · Untucked · Depends on the event · I don't wear them
8. **When would you wear a blazer or a suit?**
   Any chance I get · Work and events · Only if I have to · Never
9. **Above what temperature do you wear shorts?**
   22 °C · 25 °C · 28 °C · 31 °C · Only at the beach or at home · Never

## Left out on purpose

- **Sizes, height, weight and body shape.** The clothes are already hers, and the
  stylist is told never to comment on her body.
- **Age, job and budget.** They invite stereotypes, and the app doesn't shop.
- **What she owns.** The closet already says that.
- **Fit, prints, colors to avoid and "anything you never wear?".** These are clothes she owns, so in
  theory she wears all of them.
- **Favorite colors.** Saved looks show that.

## Example: how the AI would see it

> Wears a sweater below 22 °C, a jacket below 19 °C, and both below 16 °C.
> Too hot for long sleeves above 28 °C. Low or block heels only. Legs covered
> below 19 °C.

For a date night that feels like 14 °C in the evening, that means the sweater
and the jacket.

## For later

- **Learning on its own (idea 4).** To pick up again once this is settled. The
  AI would notice habits by itself. The risk to solve: a one-time wish becoming
  a permanent rule without her knowing.
- **"Remember this?" after a change (idea 1).** Not decided. It could be the
  safe version of idea 4, since she approves each memory.
- **Asking why on "Not for me" (idea 2).** Not decided.
- **More questions.** She hasn't used the app yet. Whatever she keeps correcting
  once she does is a candidate.
