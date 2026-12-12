I built this portfolio with Claude (Anthropic) as a coding and research agent, and I want to be specific about the
split. I set the plan: which pieces to build, what each should show, which data counts, and the rules (every modeling
choice goes in the decision log below with the alternatives rejected; nothing ships if the Discord bot's tests fail;
misses are reported as found). Claude, working in long sessions against that plan, wrote most of the code, gathered
and cleaned the data, and drafted the log. The log exists so that I can check each judgment call and defend it, and
so that you can see which numbers are fitted from data and which are assumptions.

The mistakes made along the way are in the log too: a parser that read Minnesota's DFL as Republican, a fundamentals
prior that was more confident than any poll, and a timing comparison that would have overstated how far ahead of AP
the desk called races. Each was caught by stopping at a number that looked wrong and checking it against a source.
