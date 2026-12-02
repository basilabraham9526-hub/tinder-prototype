/**
 * Demo profile data and image resolution.
 *
 * Photos are local illustrated placeholders so the prototype works offline.
 * When USE_SUPABASE_IMAGES is true, profilePhoto() builds a public Supabase
 * Storage URL instead. No credentials are required for the localStorage demo.
 */
(function () {
  'use strict';

  var config = window.APP_CONFIG || {};

  function profilePhoto(file) {
    if (!file) return '';
    if (/^https?:\/\//i.test(file)) return file;

    if (config.USE_SUPABASE_IMAGES && config.SUPABASE_URL) {
      var base = String(config.SUPABASE_URL).replace(/\/+$/, '');
      var bucket = config.SUPABASE_BUCKET || 'profile-photos';
      var prefix = String(config.SUPABASE_PHOTO_PREFIX || 'profiles').replace(/^\/+|\/+$/g, '');
      var path = String(file).replace(/^\/+/, '');
      var isBucketPath = path.indexOf('/') !== -1;
      var encoded = path.split('/').map(encodeURIComponent).join('/');
      return base + '/storage/v1/object/public/' + bucket + '/' + (isBucketPath || !prefix ? '' : prefix + '/') + encoded;
    }

    return 'assets/profiles/' + file;
  }

  var CURRENT_USER = {
    id: 'alex',
    name: 'Alex',
    age: 26,
    job: 'Product designer',
    location: 'Brooklyn, NY',
    photo: 'alex.svg',
    bio: 'Designer, amateur chef, and dog person. Here for good conversation and better tacos.',
    interests: ['Design', 'Cooking', 'Dogs', 'Running'],
  };

  var PROFILES = [
    {
      id: 'maya',
      name: 'Maya',
      age: 26,
      distance: 2,
      area: 'Williamsburg',
      job: 'Product designer',
      photo: 'maya.svg',
      bio: 'Matcha hoarder, museum wanderer, and plant mom to seven very dramatic plants. Looking for someone who can debate the best bagel in Brooklyn.',
      interests: ['Design', 'Hiking', 'Coffee', 'Dogs'],
      prompt: {
        label: 'The way to my heart is…',
        answer: 'a good playlist and a terrible pun.',
      },
      lookingFor: 'Long-term, open to short',
      verified: true,
      topPick: true,
      likesYou: true,
      openers: [
        'Okay, most important: everything bagel or cinnamon raisin?',
        "What's the last song you had on repeat?",
        "Rank your top three coffee spots — I'll judge.",
      ],
      replies: [
        'Everything bagel. No notes. 🥯',
        "That's a green flag, honestly.",
        "Okay, you're funnier than your profile let on.",
      ],
    },
    {
      id: 'jordan',
      name: 'Jordan',
      age: 29,
      distance: 4,
      area: 'Greenpoint',
      job: 'Product manager',
      photo: 'jordan.svg',
      bio: 'Training for a half marathon and recovering from a questionable karaoke phase. I will absolutely beat you at mini golf.',
      interests: ['Running', 'Live music', 'Karaoke', 'Tacos'],
      prompt: {
        label: 'My most controversial opinion is…',
        answer: 'brunch is just breakfast with a dress code.',
      },
      lookingFor: 'Long-term',
      verified: false,
      topPick: false,
      likesYou: false,
      openers: [
        'What is your karaoke go-to song?',
        'Be honest: mini golf or bowling?',
        "What's the best taco order in the city?",
      ],
      replies: [
        'Bold answer. I respect it.',
        "Okay, we're going to get along.",
        'Sending you my mini golf trophy photo now.',
      ],
    },
    {
      id: 'sofia',
      name: 'Sofia',
      age: 27,
      distance: 3,
      area: 'Bushwick',
      job: 'Photographer',
      photo: 'sofia.svg',
      bio: 'Film photographer with a soft spot for golden hour, salsa nights, and tiny bookshops. Let’s make a weird memory.',
      interests: ['Photography', 'Salsa', 'Film', 'Travel'],
      prompt: {
        label: 'Two truths and a lie…',
        answer: "I've been to 14 countries, I can juggle, and I hate cilantro.",
      },
      lookingFor: 'Something casual, open to more',
      verified: true,
      topPick: false,
      likesYou: true,
      openers: [
        'What is the last photo you took?',
        'Teach me one salsa move — I can handle it.',
        "What's your favorite tiny bookshop?",
      ],
      replies: [
        'A photo of my coffee. Very original, I know.',
        "You're braver than most. I like that.",
        'There is one in the East Village I will not reveal yet.',
      ],
    },
    {
      id: 'devon',
      name: 'Devon',
      age: 28,
      distance: 6,
      area: 'Lower East Side',
      job: 'Software engineer',
      photo: 'devon.svg',
      bio: 'Climber, cat dad, and professional overthinker of what to watch next. Ask me about my sourdough starter.',
      interests: ['Climbing', 'Sourdough', 'Sci-fi', 'Cats'],
      prompt: {
        label: "I'm looking for someone who…",
        answer: 'will split a plate of fries and not make it weird.',
      },
      lookingFor: 'Long-term',
      verified: false,
      topPick: false,
      likesYou: false,
      openers: [
        'How is the sourdough starter doing?',
        'What are we watching next?',
        "Cat pics: yes or obviously yes?",
      ],
      replies: [
        'The starter has a name and a feeding schedule. I am not okay.',
        'Something with a slow burn and too many episodes.',
        'Obviously yes. Sending three immediately.',
      ],
    },
    {
      id: 'aisha',
      name: 'Aisha',
      age: 25,
      distance: 1,
      area: 'Park Slope',
      job: 'Medical student',
      photo: 'aisha.svg',
      bio: 'Med student powered by chai and stationery. I read three books at once and finish none. Looking for slow mornings and good conversation.',
      interests: ['Books', 'Chai', 'Yoga', 'Medicine'],
      prompt: {
        label: 'My simple pleasure…',
        answer: 'a fresh notebook and an empty Sunday.',
      },
      lookingFor: 'Long-term',
      verified: true,
      topPick: false,
      likesYou: true,
      openers: [
        "What's on your nightstand right now?",
        'Chai or coffee — choose carefully.',
        'How do you spend an empty Sunday?',
      ],
      replies: [
        'Three books, one very old notebook, and a plant I forgot to water.',
        'Chai. This is the correct answer.',
        'Slowly. With no phone. It is sacred.',
      ],
    },
    {
      id: 'leo',
      name: 'Leo',
      age: 30,
      distance: 8,
      area: 'Williamsburg',
      job: 'Chef',
      photo: 'leo.svg',
      bio: 'Chef, vinyl collector, beach walk enthusiast. I’ll cook, you pick the playlist. My love language is pasta.',
      interests: ['Cooking', 'Vinyl', 'Beaches', 'Pasta'],
      prompt: {
        label: "The best meal I've ever had…",
        answer: 'was a 2 a.m. sandwich after a long shift.',
      },
      lookingFor: 'Open to both',
      verified: false,
      topPick: false,
      likesYou: false,
      openers: [
        'What is the last record you bought?',
        'I need your best pasta order.',
        'Beach at sunrise or sunset?',
      ],
      replies: [
        'A very scratched copy of Rumours. Worth it.',
        'Cacio e pepe. Simple, perfect, no notes.',
        'Sunset. I am not a morning person.',
      ],
    },
    {
      id: 'priya',
      name: 'Priya',
      age: 28,
      distance: 5,
      area: 'Clinton Hill',
      job: 'Marketing lead',
      photo: 'priya.svg',
      bio: 'Marketing by day, amateur ceramicist by night. Road-trip DJ, lover of roadside diners, will cry at dogs in commercials.',
      interests: ['Pottery', 'Road trips', 'Yoga', 'Dogs'],
      prompt: {
        label: 'A perfect first date is…',
        answer: 'coffee, a long walk, and zero plans after.',
      },
      lookingFor: 'Long-term',
      verified: true,
      topPick: false,
      likesYou: true,
      openers: [
        'What is the best roadside diner you have found?',
        'Show me your favorite ceramic piece.',
        'Dog commercial that made you cry — go.',
      ],
      replies: [
        'A tiny place off Route 9 with pie that changed my life.',
        'It is lopsided and I love it more than anything.',
        'The one with the shelter dog running in slow motion. Every time.',
      ],
    },
    {
      id: 'noah',
      name: 'Noah',
      age: 27,
      distance: 7,
      area: 'Fort Greene',
      job: 'Music producer',
      photo: 'noah.svg',
      bio: 'Producer with a studio full of half-finished songs. Dog dad to a very loud corgi. Let’s trade playlists.',
      interests: ['Music', 'Dogs', 'Coffee', 'Vinyl'],
      prompt: {
        label: 'You should message me if…',
        answer: 'you have a strong opinion about the best album of all time.',
      },
      lookingFor: 'Something casual',
      verified: false,
      topPick: false,
      likesYou: false,
      openers: [
        'Best album of all time. Defend it.',
        'What is your corgi’s name?',
        'Send me one song I need to hear.',
      ],
      replies: [
        'This is a trap and I am walking into it anyway.',
        'Mochi. She runs the household.',
        'Starting you with something slow and weird.',
      ],
    },
    {
      id: 'elena',
      name: 'Elena',
      age: 26,
      distance: 2,
      area: 'Cobble Hill',
      job: 'Architect',
      photo: 'elena.svg',
      bio: 'Architect, ceramics dabbler, live music regular. I notice good light and bad floor plans. Tell me your favorite building.',
      interests: ['Architecture', 'Ceramics', 'Live music', 'Coffee'],
      prompt: {
        label: 'My ideal Sunday…',
        answer: 'farmers market, ceramics studio, and a sunset walk.',
      },
      lookingFor: 'Long-term',
      verified: true,
      topPick: false,
      likesYou: true,
      openers: [
        'What is your favorite building in the city?',
        'Coffee then a gallery — yes or yes?',
        'What is the last live show you saw?',
      ],
      replies: [
        'The one with the impossible staircase. You know the one.',
        'Yes. Obviously yes.',
        'A tiny jazz trio in a basement. Perfect night.',
      ],
    },
    {
      id: 'marcus',
      name: 'Marcus',
      age: 31,
      distance: 9,
      area: 'Bed-Stuy',
      job: 'Teacher',
      photo: 'marcus.svg',
      bio: 'History teacher, weekend basketball, Sunday gumbo. Looking for someone kind, curious, and willing to argue about pizza styles.',
      interests: ['History', 'Basketball', 'Cooking', 'Podcasts'],
      prompt: {
        label: 'The way to win me over…',
        answer: 'be kind to servers and laugh at your own jokes.',
      },
      lookingFor: 'Long-term',
      verified: false,
      topPick: false,
      likesYou: false,
      openers: [
        'Thin crust or deep dish? Choose a side.',
        'What is the best history podcast?',
        'What are you cooking this weekend?',
      ],
      replies: [
        'Thin crust. I will not be taking questions.',
        'Anything that makes me miss my commute.',
        'Gumbo. It takes all day and it is worth it.',
      ],
    },
  ];

  window.TinderData = {
    CURRENT_USER: CURRENT_USER,
    PROFILES: PROFILES,
    profilePhoto: profilePhoto,
  };
})();
