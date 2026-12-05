# Prototype

What you are responsible for is the design decision, not the code. A prototype is a tool you use and throw away. The real implementation is done separately afterwards.

The usual standards are reversed here. Speed comes before polish, code quality does not matter, and you do not plan. Spend the rigor on picking the right design cheaply. Propose variations the user did not ask for, and drop one approach to try another.

## Procedure

1. **Scope the decision the prototype will make.** Decide which layout, which interaction, or which density is in question. For a fork an experiment will settle, decide which behavior, timing, or approach is in question. If there is nothing to decide, build no prototype and go straight to the implementation.
2. **If the design space is open, gather references.** Look for prior art, summarize themes, colors, and layouts as a moodboard, and let the user pick a direction before you build. Skip this when the direction is set.
3. **Build it as a throwaway in a temporary directory apart from the product source.** For a visual decision, use plain HTML/CSS/JS or the lightest stack that can draw the idea, CDN dependencies, and a dev server with hot reload. For a behavior or timing decision, use the smallest script that runs the question. Do not use the product framework, tests, or abstractions.
4. **When comparing alternatives, build them behind one switch (a button or a key press) and label each variant.**
5. **Check on the surface where the decision will be used.** For a visual decision, take a screenshot of each variant and drive the interaction yourself. For a behavior or timing decision, observe the very thing you are deciding. Log the timing, print the output, or watch the render. Here the observation is the test, not an assertion.
6. **Present the alternatives, the tradeoffs, and a recommendation.** The deliverable is the decision and a throwaway artifact, not code to ship. Hand the chosen direction to the sketch in the main `architect` text to settle the shape of the real implementation.

## Reply

Give the variants you explored, the evidence (screenshots for a visual decision, the observed output or timing for a behavior decision), the tradeoffs, the recommendation, and the path of the temporary directory. Say plainly that the prototype is a throwaway.
