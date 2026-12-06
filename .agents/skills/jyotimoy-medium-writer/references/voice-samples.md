# Voice & Pattern Reference (Sampled from jyotimoykashyap.medium.com)

These excerpts illustrate the recurring phrasing, pacing, honesty, and structure across Jyotimoy Kashyap's published Medium articles.

---

## 1. Opening Hooks (Warm, Honest, Exploratory)

- **From *SQLite Internals: How Indexes work?*:**
  > "Hi everyone, I’m on a journey to create a simple key-value store from scratch starting from a naive approach to a rock solid design. Well, I’m not entirely sure how much of it I can achieve but I’ll try my best."
- **From *Building a Key-Value Store from Scratch — Part 1*:**
  > "Hi everyone, its been quite sometime that I wrote here, and seems like I fall in the category of an occasional writer, but I promise to stick with this and complete what I want to start by writing this first story."
  > "Every engineer on this planet must’ve used HashMaps, its a simple key value storage which is in memory. We take that a little further and we all mostly have used a simple key value database — Redis being the most popular one. And they feel deceptively simple. I mean how one just needs to know GET, PUT and DELETE a value right? How hard can it be to build one?"
- **From *Vibe Coding a Kotlin Multiplatform App*:**
  > "For those who directly want to skip to the code. Here’s the GitHub link for the repository."
- **From *Creating Animated Navigation Bar using AVDs*:**
  > "Okay, so here’s a short story of why I am writing this and how did I come across this. Take a look at the screen recording shown below."

---

## 2. Showing the "Before / Naive" Baseline First

- **From *SQLite Internals: How Indexes work?*:**
  > "But before that let’s see what happens when you actually don’t have that construct. So let’s first look at what happens when you’ve have an SQL query like this."
  > `### What happens when you don’t have WITHOUT ROWID?`
  > "Let’s just visualize the table a bit that would be created by the above query"
- **From *API Servers at Scale — The Full Picture*:**
  > `## Level 0: The Naive Setup — No Pools At All`
  > "This is fine for a hobby project doing 10 req/sec. It falls apart the moment you get real traffic."

---

## 3. Step-by-Step Execution Traces & Plain Analogies

- **From *SQLite Internals: How Indexes work?*:**
  > "Consider the above query here now. If we had the schema WITH ROWID, then:
  > 1. The query first has to search the index B-Tree (the one we created) looking for any entry that contains the matching value for “apple”.
  > 2. When an entry is found in the index, the rowid is extracted and used to search the main table.
  > 3. Then the count value is read out of the main table and returned.
  > Hence, 2 separate binary searches are required to fulfill the request."
- **From *Building an Animated Stacked Bar Chart in Jetpack Compose*:**
  > "Inside the function, we convert raw data into proportions (each value divided by the total). Think of it like slicing a pizza — we need to know what fraction of the whole each piece represents."

---

## 4. Candid Asides & Honest Trade-Offs

- **From *SQLite Internals: How Indexes work?*:**
  > "Skipping rowid has its fair share of trade-offs and the decision lies whether for your problem this solution works or not. Hence, we should not treat it as a magical optimization for any schema. To be honest, the use case of such constructs is actually very niche and mostly we wouldn’t even care, but when it comes to building performant systems, every token that is written matters."
- **From *Building a Key-Value Store from Scratch — Part 1*:**
  > "A brutally honest benchmark. SQLite is heavily optimized C code. If our future custom engine can’t beat — or at least justify its complexity against — SQLite, we’ll know immediately."
- **From *Vibe Coding a Kotlin Multiplatform App*:**
  > "That felt like a solid bare minimum to get started with — although I later realized I even forgot to add a delete functionality for logged work 😅."
- **From *Building a Clean & Reusable Dropdown Menu*:**
  > "In software, its always good to breakdown the problem into smaller pieces so that we can stitch them together. (I am still not that good at it 😅)"
- **From *Creating Animated Navigation Bar using AVDs*:**
  > "Scalability: Nope, we aren’t talking about that 'scalability'. Its just the graphics scalability that is superior in AVDs."

---

## 5. Typical Section Headings

- `What We’ll Build` / `Preview`
- `The Problem` / `Problem Statement`
- `Inspiration`
- `Why <Tech> ?`
- `What happens when you don’t have <X>?` / `What happens when you add <X>?`
- `Breaking Down the Code`
- `What are its Benefits?` / Trade-offs
