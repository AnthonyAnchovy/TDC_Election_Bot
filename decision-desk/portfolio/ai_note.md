I built this portfolio with Claude (Anthropic) as a coding and research agent, and I want to be specific about the
split. I chose what to build (a live Chicago forecast with a simulator readers can run, a data center power
tool from my day job's domain, an honest scorecard of my 2026 election-night desk, a World Cup replay) and the standards for it: every modeling choice goes in the decision log below with the alternatives
rejected, no change was pushed until the Discord bot's full test suite passed (it reruns on every push and before every daily data rebuild), and misses are reported as found. Claude turned that into a
written plan, then, working in long sessions against it, wrote most of the code, gathered and cleaned the data, and
drafted the log. The Decision Desk bot underneath was built the same way over the fall, with me testing it, steering
it and running it with friends on election night. The log exists so that I can check each judgment call and defend it, and
so that you can see which numbers are fitted from data and which are assumptions.

The mistakes made along the way are in the log too: a parser that read Minnesota's DFL as Republican, a fundamentals
prior that was more confident than any poll, and a timing comparison that would have overstated how far ahead of AP
the desk called races. Each was caught by stopping at a number that looked wrong and checking it against a source.
