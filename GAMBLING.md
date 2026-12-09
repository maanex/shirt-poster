# Gambling

A fun gambling activity for the Discord server. No real money, just for goofs. It runs on a weekly basis inside a Discord channel.

## Economy

- The economy resets every month. Each person starts the month with $1000.
- At the end of the month, the richest players get winner tokens:
  - 1st place: 3 winner tokens
  - 2nd place: 2 winner tokens
  - 3rd place: 1 winner token
- Why: nobody becomes a billionaire who sticks around forever, but tokens are kept across months, so people's efforts are preserved.

## Weekly game theory games

- A different game runs each week, rotating through a set of games.
- Games are grouped into categories (e.g. game theory, luck based, pots). The game chooser picks games from 4 different categories each month, so it doesn't get repetitive.
- Amounts such as entry fees, costs and prizes come from a small list of possible values, and one is picked at random each week. This keeps the amounts varied without getting weird numbers.
- Some games are bank-funded: they create new money, e.g. prizes paid by the bank. Others are player-funded: they only move money between players or remove it. Bank-funded games reward simply taking part, which is fine.
  - The game chooser prefers bank-funded games in the early weeks of the month.
  - Bank-funded games are forbidden in the final week of the month, for more tension. Exception: roulette is allowed in the final week (the house edge means it takes money out on average, and it fits the all-in final week).

### Games

- **Lowest unique number**: each player picks a number from 1 to 100. The lowest number nobody else picked wins. Player-funded entry-fee pot: the winner takes the pot. If nobody picks a unique number, everyone gets their fee back.
- **2/3 of the average**: each player picks a number. The pick closest to 2/3 of the average of all picks wins. Player-funded entry-fee pot: the winner takes the pot, and ties split it.
- **Colonel Blotto**: each player spreads soldiers across several battlefields. Every player's setup fights every other player's. Player-funded entry-fee pot: the top 3 split it 60/30/10.
- **All-pay auction with a hidden price**: everyone pays their bid, and only the highest bidder wins the prize. Players only see the range the prize is in (e.g. $1500–2000), not the exact amount. The exact amount is random within the range (not from a value list) and is revealed publicly at the end.
- **Ticket pot**: each player puts in at least $1, and each dollar is one ticket. The winner is drawn by ticket, so someone who puts in $10 against someone else's $90 has a 10% chance at the whole pot. The bank adds a bonus to the pot (e.g. +$500). Without it everyone's expected return is exactly what they paid in; with it, there's a real tradeoff between buying more tickets and spending more, and every new player dilutes everyone else's chances.
- **Highest unique bid**: the highest bid nobody else matched wins.
  - Bids are capped at $200 per day, but players can add up to $200 more each day they show up.
  - Bids can be increased but never decreased.
  - Tied bids are out, and the next highest unique bid wins instead.
  - Losers keep only 0.5x their bid. The other half goes to the winner, who also gets their entire own bid back.
  - During the week, players can see the number of bidders, who they are, and when each of them last increased their bid.
- **Roulette week**: a roulette wheel is rolled every day. Each player can place one bet per day on any standard roulette bet (colors, numbers, groups). Players pay money to bet, and a losing bet is lost entirely. A winning bet pays by how rare it is: colors pay 2x, dozens pay 3x, a single number pays 36x, and so on (standard roulette payouts). Bets are public, so players can react to each other's bets.
- **Multiplayer battleships**: each player has a 4x4 board.
  - Placing a boat on your own board costs money (e.g. $50) and earns you one shot at any cell on someone else's board (e.g. placing a boat on your B2 to shoot another player's A3).
  - Boats stay on the board for the entire week.
  - Each boat's value increases by 10% every 12 hours (compounding), so placing boats early pays off.
  - A hit pays the shooter the victim's boat value at that moment.
  - There's a public log of all shots, including who shot what. Everyone can see each player's board and where it has been hit.
  - Boats that survive the week are refunded at their increased value.
  - Each cell can only be shot once. Once shot, it's out.
  - A player can pay money to clear their board: this removes the blocked (shot) cells, but not the boats.
  - Earned shots can be fired whenever you like, but unused shots are worth nothing at the end of the week.
  - There's no limit on shots, except that a player whose whole board is full of boats can't earn more.
  - The number of boats on each player's board is public, but only as a range: 0 (important to know), 1–3, 4–6, etc.
  - A game master board (also 4x4, holding 4–8 prizes) exists from the start, so players have something to shoot at and an incentive to shoot first. Which prizes are left on it is public, but not where they are. Each prize is worth more than the cost of placing a boat. Shooting at it costs a normal shot, so players still have to place boats.
- **Houses**: there are 3–5 houses (picked at random), and each one holds a known amount of money. There's no entry fee. Each player goes to one house and picks kill or share. Choices are secret until the reveal. The players aren't known in advance. When it resolves, each house with players in it pays out as follows:
  - Only sharers: they split the money.
  - Exactly one killer: the killer gets everything.
  - Two or more killers: nobody gets anything.

### Needs refinement

- **Split or steal**

## Bounties / assassin contracts

- Players can put bounties (contracts) on other players.
- Goal: make this more complete and less repetitive than a single contract type.
