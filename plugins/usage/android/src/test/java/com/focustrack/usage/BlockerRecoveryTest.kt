package com.focustrack.usage

import com.focustrack.usage.BlockerRecovery.Action
import com.focustrack.usage.BlockerRecovery.decide
import org.junit.Assert.assertEquals
import org.junit.Test

class BlockerRecoveryTest {
    @Test
    fun neverTurnsBlockingOnWhenTheUserHadItOff() {
        assertEquals(Action.NOTHING, decide(switchedOn = false, running = false, canRepair = true))
        assertEquals(Action.NOTHING, decide(switchedOn = false, running = false, canRepair = false))
    }

    @Test
    fun leavesARunningBlockerAlone() {
        assertEquals(Action.NOTHING, decide(switchedOn = true, running = true, canRepair = true))
    }

    @Test
    fun repairsAStoppedBlockerWhenAllowed() {
        assertEquals(Action.REPAIR, decide(switchedOn = true, running = false, canRepair = true))
    }

    @Test
    fun warnsAtOnceWhenItCannotRepair() {
        assertEquals(Action.WARN, decide(switchedOn = true, running = false, canRepair = false))
    }
}
