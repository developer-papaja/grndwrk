**What each thread entry does.** The map reads a thread by this table, and `npx grndwrk check` checks it by the same one. A question is open until an entry closes it.

{{entry table}}

Write each entry as the kind it is: never steps to test inside a question, never a question that asks nothing, never a plain `claude` entry to add something while questions you still want answered are open (put it in the question, or in another `claude-asks`).
