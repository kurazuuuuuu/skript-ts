package net.krz.skriptts;

/** Every feature of the engine: one line each, in alphabetical order. */
final class Features {

    private Features() {
    }

    static Feature[] all(Engine engine) {
        return new Feature[] {
            new ActorsFeature(engine),
            new AreasFeature(engine),
            new AudioFeature(engine),
            new BlockEventsFeature(engine),
            new BlockChangesFeature(engine),
            new BlockStateFeature(engine),
            new BlockWatchFeature(engine),
            new BossbarsFeature(engine),
            new ChoicesFeature(engine),
            new ChunkTagsFeature(engine),
            new CombatEventsFeature(engine),
            new ConditionsFeature(engine),
            new ConsoleFeature(engine),
            new ContainersFeature(engine),
            new ControlFeature(engine),
            new DisplaysFeature(engine),
            new EnchantmentsFeature(engine),
            new EntitiesFeature(engine),
            new EventValuesFeature(engine),
            new ExtensionsFeature(engine),
            new FillBlocksFeature(engine),
            new FishingFeature(engine),
            new FunctionsFeature(engine),
            new HungerFeature(engine),
            new InteractionsFeature(engine),
            new InventoriesFeature(engine),
            new ItemEventsFeature(engine),
            new ItemTagsFeature(engine),
            new ItemsFeature(engine),
            new LeavesDecayFeature(engine),
            new ListsFeature(engine),
            new LoadChunkFeature(engine),
            new MathFeature(engine),
            new MessagesFeature(engine),
            new MobControlFeature(engine),
            new PaintFeature(engine),
            new ParticlesFeature(engine),
            new PermissionsFeature(engine),
            new PlayerEventsFeature(engine),
            new PlayerStateFeature(engine),
            new ResourcePacksFeature(engine),
            new ScoresFeature(engine),
            new SidebarsFeature(engine),
            new SmeltingFeature(engine),
            new TablesFeature(engine),
            new TabListFeature(engine),
            new TerrainFeature(engine),
            new TextFeature(engine),
            new TimeFeature(engine),
            new TitlesFeature(engine),
            new ValuesFeature(engine),
            new VariablesFeature(engine),
            new WorldFeature(engine),
        };
    }
}
