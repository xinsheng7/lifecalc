import type {
  CurrencyCode,
  CurrencyPreset,
  RegionalTransportComparison,
  RegionalTransportState,
  RoutePreset,
  TravelBudgetState,
  TravelTradeOffCalculation,
  TripBudgetCalculation,
  TripPreset,
} from '@/src/types/travel';

export const CURRENCY_PRESETS: Record<CurrencyCode, CurrencyPreset> = {
  MYR: {
    code: 'MYR',
    name: 'Malaysian Ringgit',
    symbol: 'RM',
    flag: '🇲🇾',
    defaultExchangeRateToMyr: 1.0,
    rateUnitLabel: '1 MYR',
    rateUnitMultiplier: 1,
  },
  JPY: {
    code: 'JPY',
    name: 'Japanese Yen',
    symbol: '¥',
    flag: '🇯🇵',
    defaultExchangeRateToMyr: 0.031, // RM3.10 / 100 JPY
    rateUnitLabel: '100 JPY',
    rateUnitMultiplier: 100,
  },
  THB: {
    code: 'THB',
    name: 'Thai Baht',
    symbol: '฿',
    flag: '🇹🇭',
    defaultExchangeRateToMyr: 0.132, // RM13.20 / 100 THB
    rateUnitLabel: '100 THB',
    rateUnitMultiplier: 100,
  },
  SGD: {
    code: 'SGD',
    name: 'Singapore Dollar',
    symbol: 'S$',
    flag: '🇸🇬',
    defaultExchangeRateToMyr: 3.32,
    rateUnitLabel: '1 SGD',
    rateUnitMultiplier: 1,
  },
  KRW: {
    code: 'KRW',
    name: 'South Korean Won',
    symbol: '₩',
    flag: '🇰🇷',
    defaultExchangeRateToMyr: 0.0033, // RM3.30 / 1,000 KRW
    rateUnitLabel: '1,000 KRW',
    rateUnitMultiplier: 1000,
  },
  TWD: {
    code: 'TWD',
    name: 'New Taiwan Dollar',
    symbol: 'NT$',
    flag: '🇹🇼',
    defaultExchangeRateToMyr: 0.138, // RM13.80 / 100 TWD
    rateUnitLabel: '100 TWD',
    rateUnitMultiplier: 100,
  },
  EUR: {
    code: 'EUR',
    name: 'Euro',
    symbol: '€',
    flag: '🇪🇺',
    defaultExchangeRateToMyr: 4.85,
    rateUnitLabel: '1 EUR',
    rateUnitMultiplier: 1,
  },
  GBP: {
    code: 'GBP',
    name: 'British Pound',
    symbol: '£',
    flag: '🇬🇧',
    defaultExchangeRateToMyr: 5.65,
    rateUnitLabel: '1 GBP',
    rateUnitMultiplier: 1,
  },
  USD: {
    code: 'USD',
    name: 'US Dollar',
    symbol: '$',
    flag: '🇺🇸',
    defaultExchangeRateToMyr: 4.45,
    rateUnitLabel: '1 USD',
    rateUnitMultiplier: 1,
  },
  CNY: {
    code: 'CNY',
    name: 'Chinese Yuan',
    symbol: '¥',
    flag: '🇨🇳',
    defaultExchangeRateToMyr: 0.62,
    rateUnitLabel: '1 CNY',
    rateUnitMultiplier: 1,
  },
  AUD: {
    code: 'AUD',
    name: 'Australian Dollar',
    symbol: 'A$',
    flag: '🇦🇺',
    defaultExchangeRateToMyr: 2.9,
    rateUnitLabel: '1 AUD',
    rateUnitMultiplier: 1,
  },
  IDR: {
    code: 'IDR',
    name: 'Indonesian Rupiah',
    symbol: 'Rp',
    flag: '🇮🇩',
    defaultExchangeRateToMyr: 0.00028, // RM2.80 / 10,000 IDR
    rateUnitLabel: '10,000 IDR',
    rateUnitMultiplier: 10000,
  },
  VND: {
    code: 'VND',
    name: 'Vietnamese Dong',
    symbol: '₫',
    flag: '🇻🇳',
    defaultExchangeRateToMyr: 0.00018, // RM1.80 / 10,000 VND
    rateUnitLabel: '10,000 VND',
    rateUnitMultiplier: 10000,
  },
};

function convertCurrencyAmount(amount: number, fromRate: number, toRate: number): number {
  if (!amount || fromRate <= 0 || toRate <= 0) return 0;
  const converted = (amount * fromRate) / toRate;
  return Math.round(converted * 100) / 100;
}

export function convertTravelBudgetCurrency(
  budget: TravelBudgetState,
  newCode: CurrencyCode,
): TravelBudgetState {
  const preset = CURRENCY_PRESETS[newCode] ?? CURRENCY_PRESETS.MYR;
  const wasForeignEntry = budget.inputMode === 'FOREIGN' && budget.currencyCode !== 'MYR';
  const willUseForeignEntry = wasForeignEntry && newCode !== 'MYR';
  const nextInputMode = newCode === 'MYR' ? 'MYR' : budget.inputMode;

  if (!wasForeignEntry) {
    return {
      ...budget,
      currencyCode: newCode,
      exchangeRateToMyr: preset.defaultExchangeRateToMyr,
      inputMode: nextInputMode,
    };
  }

  const targetRate = willUseForeignEntry ? preset.defaultExchangeRateToMyr : 1;
  const convert = (amount: number) => convertCurrencyAmount(
    amount,
    budget.exchangeRateToMyr,
    targetRate,
  );

  return {
    ...budget,
    currencyCode: newCode,
    exchangeRateToMyr: preset.defaultExchangeRateToMyr,
    exchangeRateMode: 'preset',
    exchangeRateUpdatedAt: undefined,
    exchangeRateSource: undefined,
    inputMode: nextInputMode,
    expenses: {
      ...budget.expenses,
      hotelPerNight: convert(budget.expenses.hotelPerNight),
      foodDailyPerPax: convert(budget.expenses.foodDailyPerPax),
      activities: convert(budget.expenses.activities),
      shoppingMisc: convert(budget.expenses.shoppingMisc),
    },
  };
}

export const TRIP_PRESETS: TripPreset[] = [
  {
    id: 'tokyo-7d6n',
    label: '🇯🇵 Tokyo 7D6N',
    description: '2 pax · Flights, hotel, JR pass, dining & Disney',
    state: {
      destinationName: 'Tokyo, Japan',
      currencyCode: 'JPY',
      exchangeRateToMyr: 0.031,
      durationDays: 7,
      durationNights: 6,
      paxCount: 2,
      inputMode: 'FOREIGN',
      expenses: {
        flightsAndTransport: 3200, // MYR (flights for 2)
        hotelPerNight: 16000, // JPY/night (~RM496)
        foodDailyPerPax: 5000, // JPY/day/pax (~RM155)
        activities: 30000, // JPY for 2 (Disneyland / TeamLab)
        shoppingMisc: 40000, // JPY (~RM1,240)
        contingencyPercent: 10,
      },
      monthsUntilTrip: 4,
    },
  },
  {
    id: 'bangkok-5d4n',
    label: '🇹🇭 Bangkok 5D4N',
    description: '2 pax · Flights, boutique hotel, street food & massage',
    state: {
      destinationName: 'Bangkok, Thailand',
      currencyCode: 'THB',
      exchangeRateToMyr: 0.132,
      durationDays: 5,
      durationNights: 4,
      paxCount: 2,
      inputMode: 'FOREIGN',
      expenses: {
        flightsAndTransport: 950, // MYR (AirAsia for 2)
        hotelPerNight: 2400, // THB/night (~RM316)
        foodDailyPerPax: 800, // THB/day/pax (~RM105)
        activities: 3500, // THB (Spa & river cruise)
        shoppingMisc: 6000, // THB (Chatuchak shopping)
        contingencyPercent: 10,
      },
      monthsUntilTrip: 3,
    },
  },
  {
    id: 'singapore-3d2n',
    label: '🇸🇬 Singapore 3D2N',
    description: '2 pax · Weekend getaway · Hotel, USS, MRT & dining',
    state: {
      destinationName: 'Singapore',
      currencyCode: 'SGD',
      exchangeRateToMyr: 3.32,
      durationDays: 3,
      durationNights: 2,
      paxCount: 2,
      inputMode: 'FOREIGN',
      expenses: {
        flightsAndTransport: 500, // MYR (Coach/flight for 2)
        hotelPerNight: 220, // SGD/night (~RM730)
        foodDailyPerPax: 60, // SGD/day/pax (~RM200)
        activities: 200, // SGD (USS / Gardens by the Bay)
        shoppingMisc: 150, // SGD (~RM498)
        contingencyPercent: 5,
      },
      monthsUntilTrip: 2,
    },
  },
  {
    id: 'seoul-6d5n',
    label: '🇰🇷 Seoul 6D5N',
    description: '2 pax · Flights, Hongdae stay, K-BBQ & Nami Island',
    state: {
      destinationName: 'Seoul, South Korea',
      currencyCode: 'KRW',
      exchangeRateToMyr: 0.0033,
      durationDays: 6,
      durationNights: 5,
      paxCount: 2,
      inputMode: 'FOREIGN',
      expenses: {
        flightsAndTransport: 2600, // MYR (flights for 2)
        hotelPerNight: 120000, // KRW/night (~RM396)
        foodDailyPerPax: 45000, // KRW/day/pax (~RM148)
        activities: 160000, // KRW (theme park & palace rental)
        shoppingMisc: 250000, // KRW (skincare & snacks)
        contingencyPercent: 10,
      },
      monthsUntilTrip: 5,
    },
  },
  {
    id: 'penang-roadtrip-3d2n',
    label: '🏖️ Penang 3D2N',
    description: '4 pax · Road trip · Batu Ferringhi resort & food trail',
    state: {
      destinationName: 'Penang, Malaysia',
      currencyCode: 'MYR',
      exchangeRateToMyr: 1.0,
      durationDays: 3,
      durationNights: 2,
      paxCount: 4,
      inputMode: 'MYR',
      expenses: {
        flightsAndTransport: 240, // MYR (Fuel & PLUS Tolls for 1 car)
        hotelPerNight: 450, // MYR/night (Family suite)
        foodDailyPerPax: 80, // MYR/day/pax (Char kway teow, laksa, cafes)
        activities: 200, // MYR (Escape theme park / Habitat)
        shoppingMisc: 250, // MYR (Penang biscuits & souvenirs)
        contingencyPercent: 5,
      },
      monthsUntilTrip: 1,
    },
  },
];

export const ROUTE_PRESETS: RoutePreset[] = [
  {
    id: 'kl-penang',
    label: 'KL ↔ Penang',
    description: '360 km · ~4h drive vs 1h fly vs 4.2h ETS train',
    state: {
      routeName: 'KL ↔ Penang (Return)',
      paxCount: 2,
      drive: {
        distanceKm: 720, // return trip
        travelTimeMinutes: 480, // 4h each way = 8h
        fuelConsumptionLPer100Km: 7.5,
        tollCost: 95.0, // PLUS highway return
        parkingCost: 30.0,
        wearTearPerKm: 0.1, // RM0.10/km maintenance
      },
      fly: {
        flightTicketPerPax: 190, // return ticket per pax
        baggagePerPax: 60, // return baggage per pax
        airportTransferCost: 110, // Grab to KLIA/Penang airport
        parkingAtAirport: 0,
        flightMinutes: 120, // 60m each way = 120m
        airportWaitMinutes: 240, // 2h airport buffer each way = 4h
      },
      train: {
        ticketPerPax: 160, // ETS Gold return per pax
        localTransferCost: 60, // Station Grab return
        trainMinutes: 500, // 4h 10m each way = 8h 20m
        stationWaitMinutes: 60, // 30m buffer each way
      },
    },
  },
  {
    id: 'kl-singapore',
    label: 'KL ↔ Singapore',
    description: '350 km · ~4h drive vs 1h fly vs 5h coach/bus',
    state: {
      routeName: 'KL ↔ Singapore (Return)',
      paxCount: 2,
      drive: {
        distanceKm: 700,
        travelTimeMinutes: 500,
        fuelConsumptionLPer100Km: 7.8,
        tollCost: 90.0, // PLUS + Causeway/Tuas tolls
        parkingCost: 150.0, // SG parking & VEP
        wearTearPerKm: 0.1,
      },
      fly: {
        flightTicketPerPax: 280, // Return budget flight per pax
        baggagePerPax: 70,
        airportTransferCost: 150, // Grab to KLIA & Changi MRT/taxi
        parkingAtAirport: 0,
        flightMinutes: 130,
        airportWaitMinutes: 240,
      },
      train: {
        ticketPerPax: 180, // Express Coach return per pax
        localTransferCost: 40,
        trainMinutes: 600, // 5h each way
        stationWaitMinutes: 60,
      },
    },
  },
  {
    id: 'kl-ipoh',
    label: 'KL ↔ Ipoh',
    description: '205 km · ~2.5h drive vs 2.4h ETS train',
    state: {
      routeName: 'KL ↔ Ipoh (Return)',
      paxCount: 2,
      drive: {
        distanceKm: 410,
        travelTimeMinutes: 300,
        fuelConsumptionLPer100Km: 7.2,
        tollCost: 48.0,
        parkingCost: 20.0,
        wearTearPerKm: 0.1,
      },
      fly: {
        flightTicketPerPax: 350,
        baggagePerPax: 50,
        airportTransferCost: 100,
        parkingAtAirport: 0,
        flightMinutes: 90,
        airportWaitMinutes: 240,
      },
      train: {
        ticketPerPax: 80, // ETS return per pax
        localTransferCost: 30,
        trainMinutes: 290,
        stationWaitMinutes: 40,
      },
    },
  },
];

export function calculateTripBudget(budget: TravelBudgetState): TripBudgetCalculation {
  const isForeign = budget.inputMode === 'FOREIGN' && budget.currencyCode !== 'MYR';
  const rate = Math.max(0, budget.exchangeRateToMyr);

  const durationDays = Math.max(1, budget.durationDays);
  const durationNights = Math.max(0, budget.durationNights);
  const paxCount = Math.max(1, budget.paxCount);

  // Flights / long-distance transport is always in MYR
  const transportCostMyr = Math.max(0, budget.expenses.flightsAndTransport);

  // Nightly accommodation
  const rawHotel = Math.max(0, budget.expenses.hotelPerNight) * durationNights;
  const accommodationCostMyr = isForeign ? rawHotel * rate : rawHotel;

  // Daily food across all travelers
  const rawFood = Math.max(0, budget.expenses.foodDailyPerPax) * durationDays * paxCount;
  const foodCostMyr = isForeign ? rawFood * rate : rawFood;

  // Activities
  const rawActivities = Math.max(0, budget.expenses.activities);
  const activitiesCostMyr = isForeign ? rawActivities * rate : rawActivities;

  // Shopping & Misc
  const rawShopping = Math.max(0, budget.expenses.shoppingMisc);
  const shoppingMiscCostMyr = isForeign ? rawShopping * rate : rawShopping;

  const subtotalCostMyr = transportCostMyr + accommodationCostMyr + foodCostMyr + activitiesCostMyr + shoppingMiscCostMyr;
  const contingencyPercent = Math.max(0, budget.expenses.contingencyPercent);
  const contingencyCostMyr = subtotalCostMyr * (contingencyPercent / 100);
  const totalTripCostMyr = subtotalCostMyr + contingencyCostMyr;

  const totalTripCostForeign = rate > 0 ? totalTripCostMyr / rate : 0;
  const costPerPersonMyr = totalTripCostMyr / paxCount;
  const costPerDayMyr = totalTripCostMyr / durationDays;
  const costPerDayPerPersonMyr = totalTripCostMyr / (durationDays * paxCount);

  const breakdownMyr = {
    transport: transportCostMyr,
    stay: accommodationCostMyr,
    food: foodCostMyr,
    activities: activitiesCostMyr,
    shopping: shoppingMiscCostMyr,
    contingency: contingencyCostMyr,
  };

  const denom = totalTripCostMyr > 0 ? totalTripCostMyr : 1;
  const percentages = {
    transport: (transportCostMyr / denom) * 100,
    stay: (accommodationCostMyr / denom) * 100,
    food: (foodCostMyr / denom) * 100,
    activities: (activitiesCostMyr / denom) * 100,
    shopping: (shoppingMiscCostMyr / denom) * 100,
    contingency: (contingencyCostMyr / denom) * 100,
  };

  return {
    transportCostMyr,
    accommodationCostMyr,
    foodCostMyr,
    activitiesCostMyr,
    shoppingMiscCostMyr,
    contingencyCostMyr,
    subtotalCostMyr,
    totalTripCostMyr,
    totalTripCostForeign,
    costPerPersonMyr,
    costPerDayMyr,
    costPerDayPerPersonMyr,
    breakdownMyr,
    percentages,
  };
}

export function calculateRegionalTransport(
  transport: RegionalTransportState,
  fuelPrice = 1.99,
): RegionalTransportComparison {
  const paxCount = Math.max(1, transport.paxCount);

  // 1. Drive calculation
  const fuelUsedLiters = (transport.drive.distanceKm * (transport.drive.fuelConsumptionLPer100Km / 100));
  const fuelCost = fuelUsedLiters * Math.max(0, fuelPrice);
  const wearTearCost = transport.drive.distanceKm * Math.max(0, transport.drive.wearTearPerKm);
  const driveTotalCost = fuelCost + transport.drive.tollCost + transport.drive.parkingCost + wearTearCost;
  const driveCostPerPax = driveTotalCost / paxCount;
  const driveMinutes = transport.drive.travelTimeMinutes;

  // 2. Fly calculation
  const flightTicketsTotal = (transport.fly.flightTicketPerPax + transport.fly.baggagePerPax) * paxCount;
  const flyTransfersTotal = transport.fly.airportTransferCost + transport.fly.parkingAtAirport;
  const flyTotalCost = flightTicketsTotal + flyTransfersTotal;
  const flyCostPerPax = flyTotalCost / paxCount;
  const flyMinutes = transport.fly.flightMinutes + transport.fly.airportWaitMinutes;

  // 3. Train calculation
  const trainTicketsTotal = transport.train.ticketPerPax * paxCount;
  const trainTotalCost = trainTicketsTotal + transport.train.localTransferCost;
  const trainCostPerPax = trainTotalCost / paxCount;
  const trainMinutes = transport.train.trainMinutes + transport.train.stationWaitMinutes;

  // Determine cheapest mode per pax
  const costs = [
    { mode: 'drive' as const, cost: driveTotalCost },
    { mode: 'fly' as const, cost: flyTotalCost },
    { mode: 'train' as const, cost: trainTotalCost },
  ];
  costs.sort((a, b) => a.cost - b.cost);
  const cheapestMode = costs[0].mode;

  // Determine fastest door-to-door
  const times = [
    { mode: 'drive' as const, minutes: driveMinutes },
    { mode: 'fly' as const, minutes: flyMinutes },
    { mode: 'train' as const, minutes: trainMinutes },
  ];
  times.sort((a, b) => a.minutes - b.minutes);
  const fastestMode = times[0].mode;

  let verdictSummary = '';
  if (cheapestMode === fastestMode) {
    const modeName = cheapestMode === 'drive' ? 'Driving' : cheapestMode === 'fly' ? 'Flying' : 'Taking the train';
    verdictSummary = `${modeName} is both the cheapest and fastest option for ${paxCount} ${paxCount === 1 ? 'person' : 'people'}.`;
  } else {
    const cheapestName = cheapestMode === 'drive' ? 'Driving' : cheapestMode === 'fly' ? 'Flight' : 'Train';
    const fastestName = fastestMode === 'drive' ? 'Driving' : fastestMode === 'fly' ? 'Flight' : 'Train';
    verdictSummary = `${cheapestName} saves cash, while ${fastestName} is the fastest door-to-door option.`;
  }

  return {
    drive: {
      totalCost: driveTotalCost,
      costPerPax: driveCostPerPax,
      totalMinutes: driveMinutes,
      breakdown: `Fuel RM${fuelCost.toFixed(1)} + Toll RM${transport.drive.tollCost.toFixed(1)} + Parking RM${transport.drive.parkingCost.toFixed(1)}`,
    },
    fly: {
      totalCost: flyTotalCost,
      costPerPax: flyCostPerPax,
      totalMinutes: flyMinutes,
      breakdown: `Tickets RM${flightTicketsTotal.toFixed(1)} + Transfers RM${flyTransfersTotal.toFixed(1)}`,
    },
    train: {
      totalCost: trainTotalCost,
      costPerPax: trainCostPerPax,
      totalMinutes: trainMinutes,
      breakdown: `Tickets RM${trainTicketsTotal.toFixed(1)} + Transfers RM${transport.train.localTransferCost.toFixed(1)}`,
    },
    cheapestMode,
    fastestMode,
    verdictSummary,
  };
}

export function calculateTravelTradeOffs(
  tripCostMyr: number,
  dailyYield: number,
  hourlyRate: number,
  monthsUntilTrip: number,
  annualRate: number,
): TravelTradeOffCalculation {
  const safeCost = Math.max(0, tripCostMyr);
  const safeDailyYield = Math.max(0, dailyYield);
  const safeHourlyRate = Math.max(0, hourlyRate);
  const safeMonths = Math.max(1, monthsUntilTrip);
  const safeAnnualRate = Math.max(0, annualRate);

  const yieldDaysNeeded = safeDailyYield > 0 ? safeCost / safeDailyYield : 0;
  const workHoursNeeded = safeHourlyRate > 0 ? safeCost / safeHourlyRate : 0;
  const workDaysNeeded = safeHourlyRate > 0 ? safeCost / (safeHourlyRate * 8) : 0;

  const monthlySinkingFund = safeCost / safeMonths;

  // 6-month 0% installment bonus interest calculation:
  // (cost * (7 / 24)) * (rate / 100)
  const installmentBonusYield = (safeCost * (7 / 24)) * (safeAnnualRate / 100);

  return {
    yieldDaysNeeded,
    workHoursNeeded,
    workDaysNeeded,
    monthlySinkingFund,
    installmentBonusYield,
  };
}
