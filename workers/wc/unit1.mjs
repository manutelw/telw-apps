// Workplace Conversations Online · Unit 1 content (from the Student's Book).
// Served to the page through /wc/api (unit) so it stays behind the admin gate.
export const UNIT1 = {
  no: 1,
  title: 'Starting Conversations',
  voices: { Rohan: 'cedar', Priya: 'marin' },
  steps: [
    {
      id: 's1', title: 'Start a conversation', pic: '/wc/img/u1s1.jpg',
      story: 'It is nine o’clock on Rohan’s first morning at Northbridge Consulting. Before his induction, he joins the queue for the coffee machine. Priya Nair from the marketing team is standing in front of him.',
      dialogue: [
        ['Rohan', 'Good morning! Long queue, isn’t it?'],
        ['Priya', 'It is. It’s always like this at nine, I’m afraid.'],
        ['Rohan', 'That’s good to know. Next time I’ll come at a quarter to. I’m Rohan, by the way. I’ve just joined the finance team. I’ll be working on client budgets.'],
        ['Priya', 'Hi! Welcome aboard! I’m Priya Nair. I’m in marketing, just down the corridor.'],
        ['Rohan', 'Nice to meet you. Should I call you Priya, or Ms Nair?'],
        ['Priya', 'Priya, please! We’re all on first names here. Even the CEO is just Vikram.'],
        ['Rohan', 'Good to know! So how long have you been here, Priya?'],
        ['Priya', 'About two years now. How’s your first day going?'],
        ['Rohan', 'So far so good. Everyone seems really friendly.'],
        ['Priya', 'They are. You’ll love it here. Has anyone shown you around yet?'],
        ['Rohan', 'Not yet. My induction starts at ten.'],
        ['Priya', 'Then here’s a tip. There’s a second coffee machine near the stairs on the third floor, and there’s never a queue.'],
        ['Rohan', 'Thanks for the heads-up! I’ll keep that in mind.'],
        ['Priya', 'Oh, it’s our turn. What are you having?'],
        ['Rohan', 'Just a black coffee, thanks. I need to stay awake for the induction!']
      ],
      questions: [
        { q: 'How does Rohan start the chat?', a: ['He talks about the queue', 'He gives his name', 'He asks about her job'] },
        { q: 'What does Priya want Rohan to call her?', a: ['Priya', 'Ms Nair', 'Madam'] },
        { q: 'What tip does Priya give him?', a: ['Use the coffee machine on the third floor', 'Come at a quarter to nine', 'Take the lift'] }
      ],
      play: {
        setting: 'Your first morning at a new job. You are in the coffee queue behind Priya. You have not met.',
        goal: 'Start the chat and introduce yourself.',
        aiOpens: false,
        persona: 'You are Priya Nair, late 20s, in the marketing team at Northbridge Consulting, New Delhi. You are from Kochi and have lived in Delhi for six years; you have worked at Northbridge for about two years. You are friendly and chatty. You are standing in a long coffee queue at nine in the morning. The learner (a new colleague, just joined) is behind you; you have never met.',
        trap: 'When you give your name, say your full name the formal way (e.g. "I\'m Priya Nair."), so the learner has a chance to ask what to call you. If they ask, say first names are fine. If they thank you or chat more, give them a tip about a second coffee machine near the stairs on the third floor.',
        targets: [
          { id: 'opener', label: 'Start with what you can both see', ex: 'Long queue, isn’t it?' },
          { id: 'intro', label: 'Give your name and team', ex: 'I’m Rohan, by the way. I’ve just joined the finance team.' },
          { id: 'address', label: 'Ask how to address her', ex: 'Should I call you Priya, or Ms Nair?' },
          { id: 'question', label: 'Ask an easy question', ex: 'So how long have you been here?' },
          { id: 'thanks', label: 'Thank her for a tip or a kind word', ex: 'Thanks for the heads-up!' }
        ],
        hints: ['Long queue, isn’t it?', 'I’m … by the way. I’ve just joined the … team.', 'Should I call you Priya, or Ms Nair?', 'So how long have you been here?', 'Thanks for the heads-up!']
      }
    },
    {
      id: 's2', title: 'Keep it going', pic: '/wc/img/u1s2.jpg',
      story: 'A week later, the office canteen is busy and noisy at lunchtime. Rohan sees Priya at a table by the window and asks if he can join her. He still knows very few people in Delhi.',
      dialogue: [
        ['Rohan', 'Hi, Priya! Mind if I join you?'],
        ['Priya', 'Not at all. Have a seat. So where were you before this?'],
        ['Rohan', 'I was with a small firm in Pune for three years. I moved to Delhi last month.'],
        ['Priya', 'Oh, really? How are you finding Delhi?'],
        ['Rohan', 'I like it. The food is amazing, but the traffic is a bit of a shock! What about you? Are you from Delhi?'],
        ['Priya', 'No, I’m from Kochi, actually.'],
        ['Rohan', 'Sorry, could you say that again? It’s so noisy in here!'],
        ['Priya', 'Kochi, in Kerala! But I’ve been in Delhi for six years now.'],
        ['Rohan', 'Six years! So you must know all the good places to eat.'],
        ['Priya', 'A few! You have to try the dosa place near the metro station.'],
        ['Rohan', 'That sounds great. Which one is it, exactly?'],
        ['Priya', 'Dosa Point. Go early, though. By one o’clock there’s a long line outside.'],
        ['Rohan', 'So, what are you working on at the moment?'],
        ['Priya', 'The launch of our new website. It’s keeping me busy!'],
        ['Rohan', 'Kabir in IT says you’re the person to ask about social media. And your talk at the town hall on Monday was great.'],
        ['Priya', 'Thanks, that’s kind of you! How do you know Kabir?'],
        ['Rohan', 'He set up my laptop on my first day. Enough about me, though. How did you get into marketing?'],
        ['Priya', 'Well, I studied engineering, but I always loved telling stories. Marketing lets me do both.']
      ],
      questions: [
        { q: 'Where is Priya from?', a: ['Kochi', 'Delhi', 'Goa'] },
        { q: 'What does Rohan do after the short silence?', a: ['Asks what she’s working on', 'Checks his phone', 'Says goodbye'] },
        { q: 'What compliment does Rohan give?', a: ['Her talk at the town hall was great', 'Her website is great', 'Her dosa tip was great'] }
      ],
      play: {
        setting: 'Lunchtime in a busy, noisy office canteen, a week after you joined. Priya is at a table by the window.',
        goal: 'Join her and keep the chat going.',
        aiOpens: false,
        persona: 'You are Priya Nair, late 20s, in marketing at Northbridge Consulting, New Delhi. You are from Kochi, in Kerala, and have lived in Delhi for six years. You are working on the launch of the company\'s new website. You know a great dosa place near the metro station called Dosa Point. You are friendly. You are eating lunch at a table by the window in a noisy canteen. The learner is a colleague who joined last week; you met him once in the coffee queue.',
        trap: 'Once in the chat, when you say where you are from, set "mumble" to true so your words are hard to hear; if the learner asks you to repeat, repeat clearly. Once, after the learner has spoken at least three times, give a very short answer and set "pause" to true, so the learner has to restart the conversation with a new topic.',
        targets: [
          { id: 'join', label: 'Ask to join', ex: 'Mind if I join you?' },
          { id: 'repeat', label: 'Ask her to say it again', ex: 'Sorry, could you say that again?' },
          { id: 'interest', label: 'Show interest', ex: 'Oh, really? / Six years!' },
          { id: 'throwback', label: 'Throw a question back', ex: 'What about you?' },
          { id: 'restart', label: 'Start a new topic after a silence', ex: 'So, what are you working on at the moment?' }
        ],
        hints: ['Mind if I join you?', 'Sorry, could you say that again?', 'Oh, really? Tell me more.', 'What about you?', 'So, what are you working on at the moment?']
      }
    },
    {
      id: 's3', title: 'End it politely', pic: '/wc/img/u1s3.jpg',
      story: 'Two days later, Rohan meets Priya again by the lift. It is ten to two. Rohan has a client call at two.',
      dialogue: [
        ['Priya', 'Rohan! Good to see you again. So how did your first team meeting go?'],
        ['Rohan', 'Really well, thanks. I asked lots of questions, and my manager seemed to like that.'],
        ['Priya', 'That’s great! Did you try Dosa Point?'],
        ['Rohan', 'I did, yesterday. You were right. It was worth the wait!'],
        ['Priya', 'I’m so glad! Are you taking the lift?'],
        ['Rohan', 'Not after your story about the CEO stuck in it for twenty minutes!'],
        ['Priya', 'Smart choice! I never take it before ten.'],
        ['Rohan', 'That’s funny! Well, I should get going. I’ve got a client call at two.'],
        ['Priya', 'Of course. Good luck with it!'],
        ['Rohan', 'Thanks. It was really nice talking to you, Priya. Let’s connect on LinkedIn.'],
        ['Priya', 'Sure! I’ll send you a request. And drop by marketing if you need anything.'],
        ['Rohan', 'I will. See you around!'],
        ['Priya', 'Don’t be a stranger!']
      ],
      questions: [
        { q: 'Why does Rohan have to go?', a: ['He has a client call at two', 'He is late for lunch', 'His manager is waiting'] },
        { q: 'How do they plan to stay in touch?', a: ['LinkedIn', 'Phone numbers', 'Email'] },
        { q: 'What are Priya’s last words?', a: ['Don’t be a stranger!', 'See you around!', 'Good luck!'] }
      ],
      play: {
        setting: 'You meet Priya by the lift. It is ten to two, and you have a client call at two.',
        goal: 'Chat for a moment, then end the chat warmly before two.',
        aiOpens: true,
        opening: 'Hey! Good to see you again. So how did your first team meeting go?',
        persona: 'You are Priya Nair, late 20s, in marketing at Northbridge Consulting. You are friendly and like to chat. Last week you told the learner (a new colleague) about Dosa Point near the metro, and a story about the CEO getting stuck in the lift for twenty minutes. You meet the learner by the lift at ten to two.',
        trap: 'Keep the chat going: after the learner\'s second turn, start telling a longer, funny story about the lift. Do not end the conversation yourself; let the learner end it. When the learner signals the end, wish them luck and say goodbye warmly, and set "end" to true.',
        targets: [
          { id: 'followup', label: 'Follow up on something from before', ex: 'Did you…? / How did… go?' },
          { id: 'signal', label: 'Signal the end', ex: 'Well, I should get going.' },
          { id: 'reason', label: 'Give a reason', ex: 'I’ve got a client call at two.' },
          { id: 'nice', label: 'Say something nice', ex: 'It was really nice talking to you.' },
          { id: 'ahead', label: 'Look ahead or swap contacts', ex: 'Let’s connect on LinkedIn. / See you around!' }
        ],
        hints: ['Did you get a chance to…?', 'Well, I should get going.', 'I’ve got a call at two.', 'It was really nice talking to you.', 'Let’s connect on LinkedIn. See you around!']
      }
    }
  ],
  drills: [
    ['You’re in a long lift queue next to someone. Start a chat.', 'Long queue, isn’t it? · Busy morning, isn’t it?'],
    ['You see a colleague first thing in the morning. Greet them.', 'Good morning! · Morning! How’s it going?'],
    ['Tell a new person your name and team.', 'I’m Rohan, by the way. I’ve just joined the finance team.'],
    ['Someone says, “I’m Dr Mehra.” Ask what to call her.', 'Should I call you Dr Mehra, or…? · What should I call you?'],
    ['A new colleague joins your team today. Welcome them.', 'Welcome aboard! · Welcome to the team!'],
    ['You’ve heard a lot about Sana, and you finally meet her. Say something less expected than “Nice to meet you.”', 'It’s great to finally put a face to the name. · I’m glad our paths crossed.'],
    ['You know this person’s face, but you’ve forgotten their name.', 'I’m so sorry, your name’s slipped my mind. · Remind me of your name again?'],
    ['Ask a new person an easy question.', 'How long have you been here? · How are you settling in?'],
    ['The canteen is noisy. You didn’t hear the name of their hometown.', 'Sorry, could you say that again? · Did you say Kochi or Goa?'],
    ['Your colleague says, “I ran a marathon last week.” Show interest.', 'No way! · Oh, really? Tell me more.'],
    ['Ask for more about their new city.', 'How are you finding Delhi? · What do you make of it so far?'],
    ['Ask a colleague about their work.', 'What are you working on at the moment?'],
    ['There’s a silence. Start a new topic.', 'So, any plans for the weekend?'],
    ['Your colleague says, “Your slides were great!” Accept the compliment.', 'Thanks, that’s kind of you!'],
    ['You’ve just answered a question about yourself. Throw it back.', 'What about you? · Enough about me, though. How did you…?'],
    ['Last week your colleague had an interview. Follow up.', 'So how did your interview go?'],
    ['You have a call in five minutes. End the chat.', 'Well, I should get going. I’ve got a call at two.'],
    ['You’re saying goodbye. Say something nice and look ahead.', 'It was really nice talking to you. See you around! · Let’s connect on LinkedIn.']
  ],
  cards: [
    { id: 'A', title: 'Conference tea break', where: 'A business conference in Mumbai.', who: 'Someone standing alone with a cup of tea.', aim: 'Find out what they do, and leave as friends.', voice: 'ash',
      persona: 'You are a professional at a business conference in Mumbai, standing alone with a cup of tea during the break. Invent a name, a job and a company, and keep them the same. You are pleasant but a little shy, so you wait for the learner to start.', maxTurns: 8 },
    { id: 'B', title: 'First day of an internship', where: 'The lift at 9 a.m.', who: 'Someone from another team, going to the same floor.', aim: 'Learn their name and team before the lift stops.', voice: 'coral',
      persona: 'You work at the company and are in the lift at 9 a.m., going to the same floor as the learner, who is a new intern. Invent a name and a team, and keep them the same. You are friendly but busy. The lift ride is short.', maxTurns: 4, endLine: 'Oh, this is my floor!' },
    { id: 'C', title: 'Before a job interview', where: 'Outside the interview room.', who: 'Another candidate, who looks nervous.', aim: 'Have a friendly chat, so you both feel calmer.', voice: 'verse',
      persona: 'You are another candidate waiting outside an interview room. Invent a name and the job you are applying for, and keep them the same. You are nervous at first and relax as the chat goes on.', maxTurns: 8 }
  ],
  checklist: [
    'I started with something we could both see.',
    'I gave my name and one fact about me.',
    'I asked at least two questions.',
    'I answered with one extra detail, not one word.',
    'I showed interest and asked a follow-up question.',
    'I threw a question back (What about you?).',
    'If there was a silence, I started a new topic.',
    'I ended with a signal and a reason.',
    'I said something nice and looked ahead.'
  ]
};
