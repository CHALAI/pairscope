const demoPairs = [
  {
    id: 'orbit',
    prompt: 'Why do astronauts float in orbit if Earth’s gravity still pulls on them? Explain it to a curious ten-year-old.',
    answer_a: 'Imagine you’re in a lift and the floor suddenly drops away. For a moment, you and your backpack would fall together. The backpack would seem to float beside you.\n\nThat’s what happens in orbit. The space station and everyone inside it are falling toward Earth together. They’re also moving sideways so fast that Earth curves away beneath them. They keep falling and keep missing the ground.',
    answer_b: 'Gravity is still strong at the space station. It pulls the astronauts and the station toward Earth at the same rate.\n\nOn Earth, you feel your weight because the floor pushes up against your feet. In orbit, the floor is falling right along with you, so you don’t feel that push. That’s why you can float from one end of the station to the other.',
  },
  {
    id: 'schedule',
    prompt: 'I need 45 minutes to pack, 25 minutes to reach the station and a 10-minute buffer. My train leaves at 9:15. When should I start packing? Show the steps.',
    answer_a: 'Start at 7:55. Work backward from 9:15. Arrive at 9:05 to leave a spare 10 minutes. Leave home at 8:40 for the 25-minute trip. Packing starts 45 minutes before that, at 7:55.',
    answer_b: 'You’ll need 45 + 25 + 10 = 80 minutes in total. Taking that away from 9:15 puts you at 8:05, so set a reminder for then.',
  },
  {
    id: 'notice',
    prompt: 'Rewrite this as a welcoming library sign in 20 words or fewer. “The utilization of mobile telephony is strictly prohibited within the confines of this reading room.”',
    answer_a: 'Please silence your phone and take calls outside. Thank you for helping everyone enjoy a quiet space.',
    answer_b: 'Welcome to the reading room. Please step outside to use your phone. Thanks for keeping this space quiet.',
  },
  {
    id: 'data',
    prompt: 'A café sold 10, 12, 13, 15 and 100 pastries on five successive days. Which single number best describes a typical day, and why?',
    answer_a: 'The mean is 30 pastries per day. This is a helpful figure for estimating how many pastries the café might need for a full week.',
    answer_b: 'I’d use the median, 13 pastries. It’s the middle count, and one unusually busy day pushes the average up to 30, higher than four of the five daily counts.',
  },
  {
    id: 'museum',
    prompt: 'Give a museum curator three distinct titles for an exhibition of photographs of empty train stations. Avoid the word “silence.”',
    answer_a: 'After the Last Departure\nTimetables for Nobody\nThe Geometry of Waiting',
    answer_b: 'Empty Platforms\nVacant Stations\nDeserted Tracks',
  },
  {
    id: 'code',
    prompt: 'In JavaScript, remove duplicate strings from an array while keeping the first occurrence of each. Give a short example.',
    answer_a: 'const unique = items => [...new Set(items)]\n\nunique(["pear", "fig", "pear"])\n// ["pear", "fig"]\n\nA Set keeps each distinct string once, in insertion order.',
    answer_b: 'const unique = items => items.filter((item, i) => items.indexOf(item) === i)\n\nunique(["pear", "fig", "pear"])\n// ["pear", "fig"]\n\nOnly strings at their first position are kept.',
  },
  {
    id: 'ambiguity',
    prompt: '“Sam called Alex after leaving the office.” Who left the office? Explain the most natural reading and suggest a clearer rewrite.',
    answer_a: 'Alex left the office because Alex appears closest to the phrase “after leaving.” You could write “After Alex left the office, Sam called.”',
    answer_b: 'Sam is the natural reading. The implied subject of “leaving” is usually the subject of the main clause. To make it explicit, write “Sam left the office and then called Alex.”',
  },
  {
    id: 'story',
    prompt: 'Write a two-sentence story about a lighthouse keeper. The second sentence should change how we read the first.',
    answer_a: 'Every night, the lighthouse keeper polished the glass until the beam reached the farthest ships. Every morning, he woke to the sound of gulls.',
    answer_b: 'Each evening the keeper climbed the tower, switched on the lamp and waited for a ship to answer. On the forty-third night, a star blinked back.',
  },
].map(pair => ({ ...pair, model_a: 'Juniper', model_b: 'Kestrel' }));

if (typeof module !== 'undefined') module.exports = demoPairs;
