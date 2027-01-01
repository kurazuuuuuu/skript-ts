package net.krz.skriptts.testplugin;

import net.milkbowl.vault.economy.AbstractEconomy;
import net.milkbowl.vault.economy.EconomyResponse;
import net.milkbowl.vault.economy.EconomyResponse.ResponseType;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Accounts by player name, for as long as the server runs. Everyone starts with 0; a negative amount throws. */
final class TestEconomy extends AbstractEconomy {
    private final Map<String, Double> accounts = new HashMap<>();

    private EconomyResponse change(String player, double amount, int sign) {
        if (amount < 0) throw new IllegalArgumentException("a negative amount");
        double before = getBalance(player);
        double after = before + sign * amount;
        if (after < 0) return new EconomyResponse(0, before, ResponseType.FAILURE, "not enough money");
        accounts.put(player, after);
        return new EconomyResponse(amount, after, ResponseType.SUCCESS, null);
    }

    @Override public boolean isEnabled() { return true; }
    @Override public String getName() { return "SkriptTsTest"; }
    @Override public int fractionalDigits() { return 2; }
    @Override public String format(double amount) { return amount + " coins"; }
    @Override public String currencyNamePlural() { return "coins"; }
    @Override public String currencyNameSingular() { return "coin"; }
    @Override public boolean hasAccount(String player) { return true; }
    @Override public boolean hasAccount(String player, String world) { return true; }
    @Override public double getBalance(String player) { return accounts.getOrDefault(player, 0.0); }
    @Override public double getBalance(String player, String world) { return getBalance(player); }
    @Override public boolean has(String player, double amount) { return getBalance(player) >= amount; }
    @Override public boolean has(String player, String world, double amount) { return has(player, amount); }
    @Override public EconomyResponse withdrawPlayer(String player, double amount) { return change(player, amount, -1); }
    @Override public EconomyResponse withdrawPlayer(String player, String world, double amount) { return withdrawPlayer(player, amount); }
    @Override public EconomyResponse depositPlayer(String player, double amount) { return change(player, amount, 1); }
    @Override public EconomyResponse depositPlayer(String player, String world, double amount) { return depositPlayer(player, amount); }
    @Override public boolean createPlayerAccount(String player) { return true; }
    @Override public boolean createPlayerAccount(String player, String world) { return true; }

    // No banks.
    private static final EconomyResponse NO_BANKS = new EconomyResponse(0, 0, ResponseType.NOT_IMPLEMENTED, "no banks");
    @Override public boolean hasBankSupport() { return false; }
    @Override public EconomyResponse createBank(String name, String player) { return NO_BANKS; }
    @Override public EconomyResponse deleteBank(String name) { return NO_BANKS; }
    @Override public EconomyResponse bankBalance(String name) { return NO_BANKS; }
    @Override public EconomyResponse bankHas(String name, double amount) { return NO_BANKS; }
    @Override public EconomyResponse bankWithdraw(String name, double amount) { return NO_BANKS; }
    @Override public EconomyResponse bankDeposit(String name, double amount) { return NO_BANKS; }
    @Override public EconomyResponse isBankOwner(String name, String player) { return NO_BANKS; }
    @Override public EconomyResponse isBankMember(String name, String player) { return NO_BANKS; }
    @Override public List<String> getBanks() { return List.of(); }
}
