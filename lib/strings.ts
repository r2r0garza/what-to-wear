import type { AiErrorCode, CleanerId, ProviderId } from "./ai/types.ts"
import type { IdeaRefusal } from "./ideas.ts"
import type { Category, Dare, Formality, Rating, Warmth } from "./categories.ts"
import { PAST_YEARS } from "./dates.ts"
import type { Day } from "./occasion.ts"
import type { QuestionId, QUESTIONS } from "./style-questions.ts"
import type { Sky } from "./weather.ts"

const skies: Record<Sky, string> = {
  clear: "clear",
  cloudy: "cloudy",
  fog: "fog",
  drizzle: "drizzle",
  rain: "rain",
  snow: "snow",
  storm: "thunderstorms",
}

const noForecast: Record<NonNullable<Day["missing"]>, string> = {
  undated: "",
  tooFar: "too early for a forecast",
  location: "no forecast without a location",
  failed: "the forecast didn't load",
}

const colder = {
  25: "25 °C",
  22: "22 °C",
  19: "19 °C",
  16: "16 °C",
  13: "13 °C",
  10: "10 °C",
  colder: "Only colder than 10 °C",
}

const warmer = { 22: "22 °C", 25: "25 °C", 28: "28 °C", 31: "31 °C" }

/** Every word the app shows. Translate this file to translate the app. */
export const strings = {
  back: "Back to the closet",
  appName: "What to wear",
  description: "Outfit ideas from the clothes you already own.",

  login: {
    name: "Name",
    password: "Password",
    submit: "Open the closet",
    submitting: "Opening…",
    wrong: "That name and password don't match. Try again.",
    tooMany: "Too many tries. Wait 15 minutes and try again.",
  },
  menu: "Menu",
  signOut: "Sign out",

  aiErrors: {
    setup: "The AI isn't set up yet.",
    badKey: "The AI key was not accepted.",
    signIn: "The ChatGPT sign-in has ended. Sign in again in Settings.",
    badModel: "The AI model was not found.",
    limit: "Today's AI limit is used up. Try again tomorrow.",
    busy: "The AI is busy, or out of credit. Try again in a little while.",
    refused: "The AI turned that down.",
    invalid: "The AI's answer came back garbled.",
    failed: "Something interrupted the AI.",
  } satisfies Record<AiErrorCode, string>,

  settings: {
    title: "Settings",
    provider: "AI provider",
    providers: {
      anthropic: "Anthropic",
      openai: "OpenAI",
      compatible: "OpenAI-compatible server",
      codex: "ChatGPT plan (Codex)",
      fake: "Pretend AI (for testing)",
    } satisfies Record<ProviderId, string>,
    fakeHint: "Makes up its answers. Needs no key and costs nothing.",
    apiKey: "API key",
    keySaved: "Saved. Leave empty to keep it.",
    keyMissing: "Not set",
    forgetKey: "Forget the saved key",
    codex: {
      hint: "Uses your ChatGPT subscription instead of an API key. OpenAI doesn't officially support this, so it may stop working without notice.",
      signIn: "Sign in with ChatGPT",
      signInAgain: "Sign in again",
      signedIn: "Signed in to ChatGPT.",
      signOut: "Sign out of ChatGPT when saving",
      starting: "Getting a code…",
      open: "Open the sign-in page",
      codeLabel: "and enter this code:",
      waiting: "Waiting for you to approve it there. Keep this page open.",
      expired: "That code ran out. Sign in again to get a new one.",
      failed: "The sign-in didn't work. Try again.",
      done: "Signed in. The app now uses your ChatGPT plan.",
    },
    baseUrl: "Server address",
    baseUrlHint: "Usually ends in /v1. Your key and photos are sent here.",
    describeModel: "Model for describing photos",
    outfitModel: "Model for outfit ideas",
    modelHint: "It must be able to see pictures.",
    chooseModel: "Choose a model",
    modelsLoading: "Loading the models…",
    modelsNeedKey: "Save first, and the models you can use appear here.",
    modelsFailed: (reason: string) =>
      `The models could not be loaded, so type the name. ${reason}`,
    imageModelUnlisted:
      "The ChatGPT plan doesn't list its image models. This is the one Codex uses.",
    cleanUp: "Clean up new photos",
    cleaners: {
      off: "Off",
      codex: "With the ChatGPT plan",
      openai: "With an OpenAI key",
      fake: "Pretend (for testing)",
    } satisfies Record<CleanerId, string>,
    cleanUpHints: {
      off: "Removes the background and smooths out wrinkles. The real photo is always kept.",
      codex:
        "Uses your ChatGPT sign-in and counts toward your plan's limits. The real photo is always kept.",
      openai:
        "Costs a few cents per photo. OpenAI may ask you to verify your organization first. The real photo is always kept.",
      fake: "Cuts an oval out of the photo, to show where the result goes.",
    } satisfies Record<CleanerId, string>,
    cleanUpKey: "OpenAI key",
    cleanUpSignIn:
      "Sign in first: choose the ChatGPT plan as the AI provider above. You can switch back afterwards.",
    imageModel: "Model for cleaning up photos",
    dailyLimit: "AI calls allowed per day, for everyone together",
    today: (calls: number, tokens: string) =>
      `Today so far: ${calls} ${calls === 1 ? "call" : "calls"}, ${tokens} tokens.`,
    save: "Save and check",
    saving: "Checking…",
    invalid: "Something here isn't right. Check the address and the limit.",
    notSaved: "Settings didn't save. Try again.",
    connected: (n: number) =>
      `Saved and connected. ${n} ${n === 1 ? "model" : "models"} to choose from.`,
    notConnected: (reason: string) => `Saved, but the check failed. ${reason}`,
    cleanUpNotConnected: (reason: string) =>
      `Saved, but photo clean-up won't work yet. ${reason}`,
  },

  closet: {
    add: "Add clothes",
    addLabel: "Add photos of clothes",
    railLabel: "Clothes in the closet",
    filterLabel: "Show only",
    scrollLeft: "Scroll clothes left",
    scrollRight: "Scroll clothes right",
    all: "All",
    unnamed: "New piece",
    unavailable: "Not available",
    pinned: "Must include",
    describing: "Describing…",
    undescribed: "No description",
    cleaning: "Cleaning up…",
    describingAll: "Looking at your clothes. You can keep using the app.",
    describeFailed: (n: number, reason: string) =>
      `${n} ${n === 1 ? "photo is" : "photos are"} saved but not described. ${reason}`,
    cleaningAll:
      "Cleaning up your photos. Each takes a minute or two, and you can keep using the app.",
    cleanFailed: (n: number, reason: string) =>
      `${n} ${n === 1 ? "photo wasn't" : "photos weren't"} cleaned up, so you see the real ${n === 1 ? "one" : "ones"}. ${reason}`,
    skipClean: "Leave as is",
    retry: "Try again",
    dropHere: "Drop the photos to hang them up",
    sample:
      "These are sample clothes to play with. Add photos of your own, one piece per photo, and they take over. For a suit, add the jacket and the pants as separate photos and give them similar names.",
    count: (n: number) =>
      `${n} ${n === 1 ? "piece" : "pieces"} in your closet. Tap one to edit it or build an outfit around it.`,
    uploading: (i: number, total: number) =>
      `Hanging up photo ${i} of ${total}…`,
    tooManyPhotos: (max: number) =>
      `That's a lot of photos. Add up to ${max} at a time.`,
    notAdded: (names: string, reason: string) =>
      `Could not add ${names}. ${reason}`,
  },

  uploadErrors: {
    tooBig: "Photos can be up to 25 MB.",
    unreadable: "Use a JPEG, PNG, WebP or HEIC photo.",
    full: "The closet is full. Remove some pieces to make room.",
    tooManyInspirations:
      "There's room for 50 articles and pictures. Remove some first.",
    signedOut: "You were signed out. Reload the page and sign in again.",
    failed: "Something interrupted that. Try again.",
  },

  stylist: {
    mannequin: {
      make: "See it on a mannequin",
      again: "Dress it again",
      working:
        "Dressing the mannequin. This takes a minute or two, and you can keep using the app.",
      view: "How to show this look",
      dressed: "Mannequin",
      flat: "Clothes",
      alt: (names: string) => `A mannequin wearing ${names}`,
    },
    title: "Where are you going?",
    event: "Describe the event",
    eventHint:
      "Office Christmas party at a restaurant. I want to look festive but not like a tree, and I'll be standing a lot.",
    examplesLabel: "Examples",
    examples: ["Date night", "Drinks with friends", "Work presentation"],
    ask: "Give me outfit ideas",
    stop: "Stop",
    options: "Options",
    dare: "How adventurous?",
    dares: {
      easy: "Easy",
      fresh: "Fresh",
      bold: "Surprise me",
    } satisfies Record<Dare, string>,
    weather: "Setting or venue",
    weatherHint: "Partly outdoors, strong air conditioning",
    weatherNote:
      "The forecast is looked up for you, where you are or in the place you name.",
    locating: "Checking where you are, for the weather.",
    trip: {
      title: "When is the trip?",
      hint: "Forecasts reach about two weeks ahead. After that, you get the usual weather for those dates. Up to 14 days get an outfit.",
      from: "First day",
      to: "Last day",
      plan: "Plan the outfits",
      unknown: "I don't know yet",
    },
    /** The day a look is for, such as "Day 2 · Tue, Jan 5 · Paris · …". */
    day: ({ number, date, place, weather, usual, missing }: Day) =>
      [
        number && `Day ${number}`,
        date &&
          new Date(date).toLocaleDateString("en", {
            weekday: "short",
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          }),
        place,
        weather
          ? `${usual ? "usually " : ""}${skies[weather.sky]}, ${weather.low} to ${weather.high} °C`
          : missing && noForecast[missing],
      ]
        .filter(Boolean)
        .join(" · "),
    noLocation:
      "To get the forecast, name your town, as in “date night in Monterrey”, or let this site use your location. Browsers only offer that on a secure address, one that starts with https.",
    usualWeather: `Where it says “usually”, it's too early for a forecast. That weather is the average of the same dates over the last ${PAST_YEARS} years, so it can turn out different. Check the forecast again closer to the day.`,
    weatherBy: "Weather data by Open-Meteo.com",
    style: "Always keep in mind",
    styleHint: "No high heels. I love color. I never tuck things in.",
    styleRemembered: "Remembered for next time.",
    styleSaved: "Saved.",
    styleNotSaved: "This didn't save, but it still counts for today.",
    mustInclude: "Must include:",
    clearPins: "Clear",
    working: {
      new: "Going through the closet. This can take a few minutes, and you can lock your phone.",
      more: "Digging deeper.",
      change: "Changing that look.",
    },
    seconds: (n: number) => `${n}s`,
    ready: "Your ideas are ready.",
    exhausted: {
      new: "Nothing in the closet makes a good outfit for this. Add clothes, or describe the event another way.",
      more: "There are no more good combinations for this. Try being more adventurous.",
      change: "The closet has nothing that would do that. Try another change.",
    },
    failed: {
      title: {
        new: "No outfit ideas this time",
        more: "No more ideas this time",
        change: "That look didn't change",
      },
      safe: "Your closet and the ideas you already had are safe.",
      retry: "Try again",
      close: "Close",
      invalid:
        "The AI tried twice, but its outfits didn't work, for example with a piece you don't own or no bottom. Trying again often helps.",
      clash:
        "The AI tried twice, but kept combining a dress, pants or a skirt in one outfit. Trying again often helps.",
      noTop:
        "The AI tried twice, but left out the shirt under a jacket. Try again, or add a top that suits this event.",
      noShoes:
        "The AI tried twice, but left out the shoes. Try again, or say in the event which shoes you want.",
      noPin:
        "The AI tried twice, but left out a piece you chose. Try again, or build around fewer pieces.",
    },
    refusals: {
      invalid: "Describe the event first, even in a few words.",
      busy: "The stylist is still working on your last request.",
      gone: "That idea is no longer here. Ask for new ones.",
      incomplete:
        "An outfit needs a dress, or a top and a bottom. Add one, or mark it as available.",
      shoes: "Only one pair of shoes fits in an outfit. Take one off the list.",
    } satisfies Record<IdeaRefusal | "invalid", string>,
    ideas: "Try one of these",
    builtAround: "Built around:",
    twist: "The unexpected part",
    how: "How to wear it",
    gap: (item: string) => `Would finish it off: ${item}`,
    change: "Change it",
    changing: "Changing…",
    changeLabel: (title: string) => `What would you change about ${title}?`,
    changeHint: "Change something: flats, no skirt…",
    more: "Three more ideas",
    save: "Save look",
    saved: "Saved",
    reject: "Not for me",
    rejected: (title: string) => `“${title}” is not for you.`,
    undo: "Undo",
    undoLabel: (title: string) => `Undo turning down ${title}`,
    notDone: "That didn't save. Try again.",
  },

  style: {
    title: "Your style",
    intro:
      "Your stylist goes by these answers. Tap one to change it, whenever you like.",
    offerTitle: "Help your stylist get to know you",
    offer:
      "A few quick questions, such as when you reach for a sweater. Skip any you like.",
    start: "Answer the questions",
    notNow: "Not now",
    edit: "Change your answers",
    progress: (n: number, of: number) => `Question ${n} of ${of}`,
    upTo: (n: number) => `Choose up to ${n}.`,
    feelsLike: "Go by what it feels like outside.",
    previous: "Back",
    skip: "Skip",
    next: "Next",
    done: "Done",
    clear: "Clear my answer",
    skipped: "Not answered",
    other: "Other",
    otherLabel: "Your answer",
    notSaved: "That didn't save. Check your connection and try again.",
    // The stylist reads each question with its answers, so they have to make
    // sense together. "short" is for the summary.
    questions: {
      clothes: {
        ask: "Whose clothes do you mostly wear?",
        short: "Clothes",
        answers: { womens: "Women's", mens: "Men's", both: "Both" },
      },
      sweater: {
        ask: "Below what temperature do you put on a sweater?",
        short: "Sweater below",
        answers: { ...colder, never: "Never" },
      },
      jacket: {
        ask: "Below what temperature do you put on a jacket?",
        short: "Jacket below",
        answers: { ...colder, never: "Never" },
      },
      layers: {
        ask: "Below what temperature do you wear both, a sweater and a jacket?",
        short: "Sweater and jacket below",
        answers: { ...colder, never: "Never" },
      },
      light: {
        ask: "Below what temperature is a light jacket, on its own, not enough?",
        short: "Light jacket not enough below",
        answers: { ...colder, never: "It always is enough" },
      },
      hot: {
        ask: "Above what temperature is it too hot for long sleeves?",
        short: "Too hot for long sleeves above",
        answers: { ...warmer, never: "It never is" },
      },
      taste: {
        ask: "How do you like to dress?",
        short: "Style",
        answers: {
          relaxed: "Relaxed",
          classic: "Classic",
          elegant: "Elegant",
          sporty: "Sporty",
          romantic: "Romantic",
          edgy: "Edgy",
          minimal: "Minimal",
          colorful: "Colorful",
        },
      },
      heels: {
        ask: "How do you feel about heels?",
        short: "Heels",
        answers: {
          love: "Love them",
          low: "Low or block heels only",
          events: "Only for special events",
          never: "Never",
        },
      },
      dresses: {
        ask: "How often would you wear a dress?",
        short: "Dresses",
        answers: {
          any: "Any day",
          events: "Mostly for events",
          hardly: "Hardly ever",
          never: "Never",
        },
      },
      skirts: {
        ask: "How often would you wear a skirt?",
        short: "Skirts",
        answers: {
          any: "Any day",
          events: "Mostly for events",
          hardly: "Hardly ever",
          never: "Never",
        },
      },
      legs: {
        ask: "Below what temperature do you want your legs covered?",
        short: "Legs covered below",
        answers: { ...colder, always: "Always", never: "Never" },
      },
      shirts: {
        ask: "How do you like to wear a button-up shirt?",
        short: "Button-up shirts, tucked in or not",
        answers: {
          in: "Tucked in",
          out: "Untucked",
          depends: "Depends on the event",
          never: "I don't wear them",
        },
      },
      blazer: {
        ask: "When would you wear a blazer or a suit?",
        short: "Blazer or suit",
        answers: {
          any: "Any chance I get",
          events: "Work and events",
          must: "Only if I have to",
          never: "Never",
        },
      },
      shorts: {
        ask: "Above what temperature do you wear shorts?",
        short: "Shorts above",
        answers: {
          ...warmer,
          beach: "Only at the beach or at home",
          never: "Never",
        },
      },
    } satisfies {
      [Id in QuestionId]: {
        ask: string
        short: string
        answers: Record<(typeof QUESTIONS)[Id]["answers"][number], string>
      }
    },
  },

  buying: {
    title: "Thinking of buying",
    link: (n: number) =>
      n ? `Thinking of buying (${n})` : "Thinking of buying",
    intro:
      "Take a photo in the store, or use a screenshot. You'll see what it goes with in your closet before you pay for it.",
    add: "Add something",
    addLabel: "Add a photo of something you may buy",
    uploading: "Sending the photo…",
    looking: "Looking at the photo…",
    working:
      "Trying it with your clothes. This can take a minute or two, and you can lock your phone.",
    /** Instead of the AI's own words, when those can't be shown. */
    owned: (n: number) =>
      n
        ? `You already own ${n} ${n === 1 ? "piece" : "pieces"} like this.`
        : "",
    similar: "What you already own",
    closest: "The closest you own",
    ratings: {
      worth: "Worth buying",
      similar: "You already have something similar",
      consider: "Consider how often you'd wear it",
    } satisfies Record<Rating, string>,
    result: (looks: number, pieces: number) =>
      looks
        ? `${looks} good ${looks === 1 ? "outfit" : "outfits"} with ${pieces} ${pieces === 1 ? "piece" : "pieces"} you own.`
        : "No good outfits with what you own.",
    looks: (n: number) => (n === 1 ? "1 outfit" : `${n} outfits`),
    event: (name: string) => `What would you wear ${name} for?`,
    eventHint: "For something special? A wedding…",
    again: "Look again",
    wrong: "Not what this is?",
    correction: (name: string) => `What is ${name} really?`,
    correctionHint: "It's a henley, not a cardigan",
    correct: "Correct it",
    buy: "I bought it",
    buyTitle: "Keep its outfits too?",
    buyText: (n: number) =>
      `It moves to your closet. ${n === 1 ? "Its outfit" : `Its ${n} outfits`} can go to your saved looks.`,
    withLooks: "Keep the outfits",
    onlyPiece: "Only the piece",
    notYet: "Not yet",
    drop: "Not buying it",
    dropTitle: (name: string) => `Forget about ${name}?`,
    dropText: "Its photo and outfits are deleted. Your closet stays as it is.",
    confirmDrop: "Yes, forget it",
    keep: "Keep it here",
    failed: {
      incomplete:
        "Your closet needs more clothes before this can become an outfit. An outfit takes a dress, or a top and a bottom.",
      invalid:
        "The AI tried twice, but its outfits didn't work. Looking again often helps.",
    },
  },
  inspiration: {
    title: "Inspiration",
    intro:
      "Add articles and pictures you like, and your stylist picks up what's current. You choose which tips count.",
    textLabel: "Text of an article",
    textHint: "Paste the text of an article",
    addText: "Get tips from it",
    addPictures: "Add pictures",
    addPicturesLabel: "Add pictures or screenshots",
    uploading: (i: number, total: number) =>
      `Sending picture ${i} of ${total}…`,
    empty: "Nothing here yet. A screenshot of an article works too.",
    article: "Article",
    picture: "Picture",
    pictureAlt: (name: string) => `The picture you added: ${name}`,
    working: "Looking for tips. This takes a few seconds.",
    nothing: "There was nothing about clothes in it.",
    check: "Change or empty any tip you don't like, then use the rest.",
    since: (day: string) => `Your stylist goes by these since ${day}.`,
    old: "These are more than 6 months old, so your stylist no longer uses them.",
    tip: (n: number) => `Tip ${n}`,
    editHint: "Tips you leave empty are dropped.",
    use: "Use these tips",
    useAgain: "Use them again",
    save: "Save tips",
    edit: "Edit",
    retry: "Try again",
    remove: "Remove",
    removeLabel: (name: string) => `Remove ${name}`,
    removeTitle: "Remove this inspiration?",
    removeText: "Your stylist stops using its tips.",
    confirmRemove: "Yes, remove it",
    keep: "Keep it",
  },
  looks: {
    title: "Saved looks",
    link: (n: number) => (n ? `Saved looks (${n})` : "Saved looks"),
    empty: "Save an idea you like and it stays here for next time.",
    rejectedTitle: "Not for me",
    rejectedLink: (n: number) => (n ? `Not for me (${n})` : "Not for me"),
    rejectedEmpty:
      "Ideas you turn down are kept here, in case you change your mind.",
    restored: (title: string) => `“${title}” is back with your ideas.`,
    seeIdeas: "See your ideas",
    wear: "I wore this",
    wornOn: "Worn on",
    notWorn: "Not worn",
    gone: (n: number) =>
      n === 1
        ? "One piece is no longer in the closet."
        : `${n} pieces are no longer in the closet.`,
    allGone: "These pieces are no longer in the closet.",
    remove: "Remove",
    confirmTitle: "Remove this look?",
    confirmText: "It leaves your saved looks. Your clothes stay in the closet.",
    confirm: "Yes, remove it",
    keep: "Keep it",
  },

  piece: {
    name: "Name",
    category: "Type",
    formality: "How dressy",
    warmth: "How warm",
    unset: "Not set",
    details: "Details",
    detailsHint: "Color, fabric, fit, anything a stylist should know",
    available: "Available to wear",
    availableHint: "Turn off while it's in the laundry or lent out.",
    pin: "Build an outfit around this",
    unpin: "Stop building around this",
    photoShown: "Photo to show",
    cleanPhoto: "Cleaned up",
    realPhoto: "Real photo",
    cleanUp: "Clean up this photo",
    cleanUpAgain: "Clean it up again",
    cleaningUp: "Cleaning up the photo…",
    photoNotChanged: "That didn't work. Try again.",
    describe: "Describe it for me",
    describing: "Looking at the photo…",
    save: "Save changes",
    saving: "Saving…",
    notSaved: "Changes didn't save. Try again.",
    remove: "Remove from closet",
    close: "Close",
    confirmTitle: "Remove this piece?",
    confirmText: "Its photo is deleted for good.",
    confirm: "Remove it",
    keep: "Keep it",
    notRemoved: "It wasn't removed. Try again.",
  },

  categories: {
    Dresses: "Dresses",
    Tops: "Tops",
    Knitwear: "Knitwear",
    Bottoms: "Bottoms",
    Jackets: "Jackets",
    Shoes: "Shoes",
    Bags: "Bags",
    Accessories: "Accessories",
    Other: "Other",
  } satisfies Record<Category, string>,

  formalities: {
    casual: "Casual",
    smart: "Smart",
    dressy: "Dressy",
  } satisfies Record<Formality, string>,

  warmths: {
    light: "Light",
    medium: "Medium",
    warm: "Warm",
  } satisfies Record<Warmth, string>,
}

export type UploadError = keyof typeof strings.uploadErrors
