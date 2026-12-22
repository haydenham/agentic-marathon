export interface Race { id: string; name: string; short: string; city: string; date: string }

// Every date here must be checked against the race's own site before launch.
// The full list comes with the Claude step; anything else goes through "Another race".
export const RACES: Race[] = [
  { id: "milwaukee-2027", name: "Milwaukee Marathon", short: "Milwaukee", city: "Milwaukee, WI", date: "2027-04-10" },
  { id: "boston-2027", name: "Boston Marathon", short: "Boston", city: "Boston, MA", date: "2027-04-19" },
  { id: "grandmas-2027", name: "Grandma's Marathon", short: "Grandma's", city: "Duluth, MN", date: "2027-06-19" },
  { id: "chicago-2027", name: "Chicago Marathon", short: "Chicago", city: "Chicago, IL", date: "2027-10-10" },
];
